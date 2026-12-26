# RADIUS source edition, modified 2026-12-26. SPDX-License-Identifier: AGPL-3.0-only
"""Stable fleet identifiers and the equipment subset of the unchanged CIS detector."""
import re
import unicodedata

from src.cis_classes import CIS_CLASS_NAMES

# Ordinary mainland plates including new energy and trailer plates. Special
# formats can be reviewed and entered manually even when this check fails.
GATE_PLATE = re.compile(
    r'(?=.*[0-9])[京沪津渝冀晋蒙辽吉黑苏浙皖闽赣鲁豫鄂湘粤桂琼川贵云藏陕甘青宁新]'
    r'[A-HJ-NP-Z][A-HJ-NP-Z0-9]{4,5}[A-HJ-NP-Z0-9挂学警港澳领使]'
)


KINDS = {
    '未分类': None, '小客车': None, '轻型货车': None, '重型货车': None,
    '自卸车': CIS_CLASS_NAMES[3], '矿用自卸车': CIS_CLASS_NAMES[3],
    '预制构件运输车': CIS_CLASS_NAMES[1], '搅拌车': CIS_CLASS_NAMES[5],
    '推土机': CIS_CLASS_NAMES[2], '挖掘机': CIS_CLASS_NAMES[4],
    '压路机': CIS_CLASS_NAMES[8], '装载机': CIS_CLASS_NAMES[9], '其他': None,
}


def normalize_identifier(value):
    if not isinstance(value, str):
        raise ValueError('请填写车牌或 EQ- 开头的设备编号')
    text = unicodedata.normalize('NFKC', value).strip().upper()
    if text.startswith('EQ-'):
        if not re.fullmatch(r'EQ-[A-Z0-9][A-Z0-9-]{1,16}', text):
            raise ValueError('设备编号应为 EQ- 加 2 至 17 位字母、数字或连字符')
        return text
    text = re.sub(r'[\s·.．-]', '', text)
    if not re.fullmatch(r'[\u3400-\u9fffA-Z][\u3400-\u9fffA-Z0-9]{4,11}', text) or not re.search(r'\d', text):
        raise ValueError('请核对车牌，场内无牌设备请使用 EQ- 编号')
    return text


def asset_record(identifier, vehicle_kind, terminal, bound_at=0):
    return {'identifier': identifier, 'id_kind': '设备编号' if identifier.startswith('EQ-') else '车牌',
            'vehicle_kind': vehicle_kind, 'cis_class': KINDS.get(vehicle_kind), 'terminal': terminal, 'bound_at':bound_at}
