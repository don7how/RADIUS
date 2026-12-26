"""Local visual inspection of an open truck bed or a loader bucket."""
import math
import re
from pathlib import Path
from threading import Lock

import cv2
import numpy as np
import torch
from PIL import Image

WEIGHTS = Path(__file__).resolve().parents[1] / 'models/payload/Qwen3-VL-2B-Instruct'
LABELS = {'full':'目测接近满载', 'partial':'有料、未满', 'not_full':'目测未满', 'empty':'空斗或仅有残留', 'unknown':'无法判断'}
TARGETS = {'truck':'open cargo bed of a dump truck', 'bucket':'scoop/bucket of a wheel loader or excavator'}
RULES = {'full':'可见物料接近斗沿或明显高于斗沿。', 'partial':'可见物料，斗内仍有明显余量。',
         'empty':'斗内以裸露底板或少量残料为主。','not_full':'判断均支持未满，空斗与少量物料仍需复核。','unknown':'当前画面不足以判断料面与斗沿的位置。'}


class PayloadReader:
    def __init__(self):
        self.lock = Lock()
        self.model = None

    def load(self):
        if self.model is not None:
            return
        from transformers import AutoProcessor, Qwen3VLForConditionalGeneration
        if not (WEIGHTS / 'model.safetensors').is_file():
            raise FileNotFoundError('请先安装装载检查权重')
        self.device = 'cuda' if torch.cuda.is_available() else 'cpu'
        dtype = torch.bfloat16 if self.device=='cuda' and torch.cuda.is_bf16_supported() else (
            torch.float16 if self.device=='cuda' else torch.float32)
        processor = AutoProcessor.from_pretrained(WEIGHTS, local_files_only=True)
        model = Qwen3VLForConditionalGeneration.from_pretrained(
            WEIGHTS, local_files_only=True, dtype=dtype, attn_implementation='sdpa').to(self.device).eval()
        self.tokens = [processor.tokenizer.encode(c,add_special_tokens=False)[0] for c in 'ABCD']
        self.model, self.processor = model, processor

    def inputs(self, image, prompt):
        messages = [{'role':'user','content':[{'type':'image'},{'type':'text','text':prompt}]}]
        text = self.processor.apply_chat_template(messages, tokenize=False, add_generation_prompt=True)
        return self.processor(text=[text], images=[image], return_tensors='pt').to(self.device)

    def choice(self, image, prompt, count):
        inputs = self.inputs(image,prompt)
        logits = self.model(**inputs, use_cache=False, logits_to_keep=1).logits[0,-1].float()
        return logits[self.tokens[:count]].softmax(0).cpu().tolist()

    def describe(self, image, subject):
        prompt=(f'Briefly describe what is inside the {subject}. Is it empty, partially filled below the sides, '
                'or heaped above the sides? If not visible say so. Do not describe the surrounding ground.')
        inputs=self.inputs(image,prompt)
        tokens=self.model.generate(**inputs,max_new_tokens=48,do_sample=False)
        return self.processor.decode(tokens[0,inputs.input_ids.shape[1]:],skip_special_tokens=True).strip()

    def ground(self, image, target):
        subject = 'open dump truck cargo bed, excluding the cabin' if target=='truck' else 'excavator or loader scoop bucket'
        prompt = (f'Locate the {subject} in the image. Return only its bounding box in normalized '
                  '0–1000 coordinates [x1,y1,x2,y2]. If there is no such object, return [].')
        inputs=self.inputs(image,prompt)
        tokens=self.model.generate(**inputs,max_new_tokens=44,do_sample=False)
        reply=self.processor.decode(tokens[0,inputs.input_ids.shape[1]:],skip_special_tokens=True)
        match=re.search(r'\[\s*(\d{1,4})\s*,\s*(\d{1,4})\s*,\s*(\d{1,4})\s*,\s*(\d{1,4})\s*\]',reply)
        if match:
            a,b,c,d=map(int,match.groups())
            if 0<=a<c<=1000 and 0<=b<d<=1000:
                return a/1000,b/1000,c/1000,d/1000
        return None

    @staticmethod
    def proposals(frame,target,locator):
        ids=[3] if target=='truck' else [4,9]
        detection=locator.predict(frame,classes=ids,conf=.30,imgsz=640,verbose=False)[0]
        return sorted(detection.boxes.xyxy.cpu().tolist(),key=lambda b:(b[2]-b[0])*(b[3]-b[1]),reverse=True)

    @torch.inference_mode()
    def inspect(self, frame, target='truck', roi=None, candidates=None):
        h,w=frame.shape[:2]
        box=[0,0,w,h]
        focus='全景'
        def result(code, note=None):
            return {'code':code, 'label':LABELS[code], 'reason':note or RULES[code], 'target':target,
                    'box':[box[0]/w,box[1]/h,box[2]/w,box[3]/h], 'focus':focus,
                    'model':'Qwen3-VL-2B-Instruct', 'review':code=='unknown'}
        if roi is not None:
            box=[round(v*axis) for v,axis in zip(roi,(w,h,w,h))]
            focus='手动选区'
        elif candidates:
            x1,y1,x2,y2=candidates[0]
            if len(candidates)>1:
                a,b,c,d=candidates[1]
                if (c-a)*(d-b)>.43*(x2-x1)*(y2-y1):
                    return result('unknown','画面中有多个同类目标，请框选要检查的车斗。')
            # Bucket tips may extend beyond an excavator/loader's chassis box.
            pad=.15 if target=='truck' else .30
            dx=(x2-x1)*pad; dy=(y2-y1)*pad
            box=[max(0,math.floor(x1-dx)),max(0,math.floor(y1-dy)),min(w,math.ceil(x2+dx)),min(h,math.ceil(y2+dy))]
            focus='CIS 设备定位'
        x1,y1,x2,y2=box
        if x2-x1<48 or y2-y1<40:
            return result('unknown','可见目标像素太少，请使用更近的作业画面。')
        crop=frame[y1:y2,x1:x2]
        gray=cv2.cvtColor(crop,cv2.COLOR_BGR2GRAY)
        if np.ptp(np.percentile(gray,(3,97)))<16:
            return result('unknown','画面过暗、反光或缺少可辨认细节。')
        image=Image.fromarray(cv2.cvtColor(crop,cv2.COLOR_BGR2RGB))
        image.thumbnail((960,768),Image.Resampling.LANCZOS)
        what=TARGETS[target]
        visible_prompt=(f'Look closely at the {what} in this real photo. Can a human see the cargo surface or '
            'the inside floor AND the container edges well enough to assess the load? '
            'Ignore the pile on the ground, the cab, and other containers. '
            'A. Yes, the open target and its interior or its load relative to the rim are clearly visible. '
            'B. No: target absent, closed, covered, too small, ambiguous, or only exterior visible. '
            'Answer with only the letter A or B.')
        fill_prompt=(f'Inspect only the {what}. What is its visible fill state? Ignore soil outside it. '
            'A. FULL: the load is heaped to the rim or higher across most of the bed/bucket; very little capacity remains. '
            'B. PARTIAL: it contains material, but there is clearly spare capacity. One localized pile is not necessarily full. '
            'C. EMPTY: the interior is visibly empty or has only traces of residue. '
            'D. UNDETERMINED: no clear view of the target interior or rim. A raised bed alone does not show that it is empty. '
            'Select the best option. Answer with only the letter.')
        with self.lock:
            self.load()
            if roi is None:
                area=self.ground(image,target)
                if area is None:
                    return result('unknown','未定位到可检查的车厢或铲斗，可手动框选后重试。')
                a,b,c,d=area
                bw,bh=x2-x1,y2-y1
                inner=[x1+int(a*bw),y1+int(b*bh),x1+math.ceil(c*bw),y1+math.ceil(d*bh)]
                box=inner
                if inner[2]-inner[0]<55 or inner[3]-inner[1]<32:
                    return result('unknown','车斗在原画面中的像素不足，建议改用近景或高分辨率原片。')
                margin_x=round((inner[2]-inner[0])*.16);margin_y=round((inner[3]-inner[1])*.20)
                detail=frame[max(0,inner[1]-margin_y):min(h,inner[3]+margin_y),
                             max(0,inner[0]-margin_x):min(w,inner[2]+margin_x)]
                image=Image.fromarray(cv2.cvtColor(detail,cv2.COLOR_BGR2RGB))
                image.thumbnail((960,768),Image.Resampling.LANCZOS)
                focus='CIS + 车斗定位' if candidates else '视觉车斗定位'
            visibility=self.choice(image,visible_prompt,2)[0]
            scores=self.choice(image,fill_prompt,4)
            observation=self.describe(image,what).lower()
            code=corroborate(observation,scores,visibility)
            if code=='unknown' and visible_heap(observation):
                # A genuinely heaped load can hide the interior floor; verify the rim separately.
                rim=self.choice(image,f'Classify the actual contents of the {what}, ignoring the ground behind it: '
                    'A) Heavily laden, a heaped load reaching above the bed sides. B) Lightly or partly laden, space still visible. '
                    'C) Empty, just bare bed. D) Bed not visible. Output the single letter.',4)
                if rim[0]>=.92 and scores[0]>=.55:
                    code='full'
        return result(code)


def visible_heap(description):
    if re.search(r'\b(not|below|partially|unclear|uncertain)\b',description):
        return False
    return bool(re.search(r'heap\w* (?:up )?above|above (?:the |its )(?:sides|rim|sidewalls)|'
                          r'filled to the (?:brim|rim)|(?:completely|fully) (?:filled|loaded)|overflowing',description))


def corroborate(description, scores, visibility):
    if re.search(r'not visible|cannot (?:see|tell|determine)|not (?:clearly )?visible|obscured|no (?:truck|bucket)|not shown',description):
        return 'unknown'
    if visible_heap(description):
        return 'full' if scores[0]>=.85 else 'unknown'
    if visibility < .70:
        return 'unknown'
    partial=bool(re.search(r'partially|partly|some (?:gravel|soil|material|rocks|dirt)|below the (?:sides|rim)|not (?:fully |completely )?full',description))
    empty=bool(re.search(r'\bempty\b|no (?:material|load|cargo)',description)) and 'not empty' not in description
    if partial and scores[1]>=.58:
        return 'partial'
    if empty and scores[2]>=.58:
        return 'empty'
    if (empty or partial) and scores[1]+scores[2]>=.82:
        return 'not_full'
    return 'unknown'
