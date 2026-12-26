// RADIUS source edition, modified 2026-12-26. SPDX-License-Identifier: AGPL-3.0-only
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Windows.Forms;

[assembly: System.Reflection.AssemblyTitle("RADIUS 工地值守台")]
[assembly: System.Reflection.AssemblyDescription("安全半径、车辆门岗、车辆定位和装载检查")]
[assembly: System.Reflection.AssemblyVersion("1.0.0.0")]

internal static class Program {
    [STAThread]
    private static int Main(string[] args) {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        string data = Environment.GetEnvironmentVariable("RADIUS_DATA_DIR");
        if (String.IsNullOrWhiteSpace(data))
            data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "RADIUS", "SourceConsole");
        data = Path.GetFullPath(data);
        string tag;
        using (var hash = SHA256.Create())
            tag = @"Local\RADIUS.Site." + BitConverter.ToString(hash.ComputeHash(Encoding.UTF8.GetBytes(data.ToUpperInvariant())), 0, 8);
        bool first;
        using (var mutex = new Mutex(true, tag, out first))
        using (var activate = new EventWaitHandle(false, EventResetMode.AutoReset, tag + ".open"))
        using (var stop = new EventWaitHandle(false, EventResetMode.AutoReset, tag + ".stop")) {
            if (args.Contains("--stop")) { if (!first) stop.Set(); return 0; }
            if (!first) { activate.Set(); return 0; }
            try {
                Directory.CreateDirectory(Path.Combine(data, "logs"));
                using (var window = new ConsoleWindow(data, args, activate, stop)) Application.Run(window);
                return 0;
            } catch (Exception e) {
                if (!args.Contains("--background")) MessageBox.Show(e.Message,"RADIUS 无法启动",MessageBoxButtons.OK,MessageBoxIcon.Error);
                return 1;
            } finally { mutex.ReleaseMutex(); }
        }
    }
}

// Closing this native job handle releases the local worker and its own GPS receiver, including after a crash.
internal sealed class OwnedJob : IDisposable {
    [StructLayout(LayoutKind.Sequential)] private struct Limits {
        internal long processTime, jobTime; internal uint flags; internal UIntPtr min, max;
        internal uint active; internal UIntPtr affinity; internal uint priority, scheduling;
    }
    [StructLayout(LayoutKind.Sequential)] private struct Extended {
        internal Limits limits; internal ulong readOps,writeOps,otherOps,readBytes,writeBytes,otherBytes;
        internal UIntPtr processMem,jobMem,peakProcess,peakJob;
    }
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] private static extern IntPtr CreateJobObject(IntPtr security,string name);
    [DllImport("kernel32.dll")] private static extern bool SetInformationJobObject(IntPtr job,int type,ref Extended info,int length);
    [DllImport("kernel32.dll")] private static extern bool AssignProcessToJobObject(IntPtr job,IntPtr process);
    [DllImport("kernel32.dll")] private static extern bool CloseHandle(IntPtr handle);
    private IntPtr handle;
    internal OwnedJob() {
        handle=CreateJobObject(IntPtr.Zero,null);
        var info=new Extended(); info.limits.flags=0x2000;
        if(handle!=IntPtr.Zero && !SetInformationJobObject(handle,9,ref info,Marshal.SizeOf(typeof(Extended)))) Dispose();
    }
    internal void Add(Process p) { if(handle!=IntPtr.Zero) AssignProcessToJobObject(handle,p.Handle); }
    public void Dispose() { if(handle!=IntPtr.Zero){CloseHandle(handle);handle=IntPtr.Zero;} }
}

internal sealed class ConsoleWindow : Form {
    private readonly string root=AppDomain.CurrentDomain.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar);
    private readonly string data;
    private readonly bool quiet, cpu, vision, gateway;
    private readonly EventWaitHandle activate, stop;
    private readonly Label status=new Label(), details=new Label();
    private readonly Button open=new Button(), training=new Button(), folder=new Button();
    private readonly System.Windows.Forms.Timer timer=new System.Windows.Forms.Timer();
    private readonly OwnedJob job=new OwnedJob();
    private readonly object logLock=new object();
    private Process worker;
    private string origin;
    private bool closing;
    private string LogFile {get{return Path.Combine(data,"logs","desktop.log");}}

    internal ConsoleWindow(string data,string[] args,EventWaitHandle activate,EventWaitHandle stop) {
        this.data=data; this.activate=activate; this.stop=stop;quiet=args.Contains("--background");
        vision=args.Contains("--vision"); gateway=args.Contains("--gateway");
        cpu=args.Contains("--cpu") || (Control.ModifierKeys & Keys.Shift)!=0;
        Text="RADIUS 工地值守台"; Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition=FormStartPosition.CenterScreen; FormBorderStyle=FormBorderStyle.FixedDialog;MaximizeBox=false;
        AutoScaleMode=AutoScaleMode.Dpi; ClientSize=new Size(536,270);BackColor=Color.FromArgb(244,247,242);
        Font=new Font("Microsoft YaHei UI",9F);
        var top=new Label{Text="RADIUS    /    工地值守台",ForeColor=Color.FromArgb(197,240,139),BackColor=Color.FromArgb(23,40,31),
            TextAlign=ContentAlignment.MiddleLeft,Padding=new Padding(21,0,0,0),Font=new Font(Font.FontFamily,14F,FontStyle.Bold),Dock=DockStyle.Top,Height=57};
        Controls.Add(top);
        status.SetBounds(23,75,495,34);status.Font=new Font(Font.FontFamily,15F,FontStyle.Bold);status.Text="正在启动本地工作台…";Controls.Add(status);
        details.SetBounds(25,119,495,54);details.Text=vision?"正在验证本机模型。":"正在启动门岗与模拟调度。";Controls.Add(details);
        AddButton(open,"打开工作台",23,140);AddButton(training,"训练结果",171,112);AddButton(folder,"数据与日志",291,124);
        open.Enabled=training.Enabled=false;
        open.BackColor=Color.FromArgb(193,234,140);
        open.Click+=(s,e)=>OpenPage("/");training.Click+=(s,e)=>OpenPage("/training_monitor.html");
        folder.Click+=(s,e)=>Process.Start(new ProcessStartInfo(data){UseShellExecute=true});
        var note=new Label{Text="关闭此窗口会停止本机服务。台账与定位记录自动保存。",ForeColor=Color.DimGray};
        note.SetBounds(25,230,490,28);Controls.Add(note);
        if(quiet){ShowInTaskbar=false;Opacity=0;}
        Shown+=(s,e)=>{if(quiet)Hide();StartWorker();};
        timer.Interval=350;timer.Tick+=(s,e)=>{
            if(stop.WaitOne(0)){Close();return;}
            if(activate.WaitOne(0)){Opacity=1;ShowInTaskbar=true;Show();WindowState=FormWindowState.Normal;Activate();if(origin!=null)OpenPage("/");}
        };timer.Start();
    }

    private void AddButton(Button b,string text,int x,int width) {
        b.Text=text;b.SetBounds(x,175,width,38);b.FlatStyle=FlatStyle.Flat;b.FlatAppearance.BorderColor=Color.FromArgb(155,177,150);Controls.Add(b);
    }
    private static string Quote(string s){return "\""+s+"\"";}
    private void Log(string text) {
        lock(logLock){try{File.AppendAllText(LogFile,DateTime.Now.ToString("HH:mm:ss")+" "+text+Environment.NewLine,Encoding.UTF8);}catch(IOException){}}
    }
    private void OnUI(Action action) {
        if(!closing && IsHandleCreated)try{BeginInvoke(action);}catch(InvalidOperationException){}
    }
    private void StartWorker() {
        try {
            string python=Path.Combine(root,"engine","python");
            if(!File.Exists(Path.Combine(python,"python.exe")))
                python=Path.Combine(root,".venv","Scripts");
            string script=Path.Combine(root,"app","serve.py");
            if(!File.Exists(Path.Combine(python,"python.exe")) || !File.Exists(script))
                throw new FileNotFoundException("请先按 README 创建 .venv 并安装依赖。");
            if(File.Exists(LogFile) && new FileInfo(LogFile).Length>2*1024*1024)
                File.Copy(LogFile,LogFile+".previous",true);
            File.WriteAllText(LogFile,"RADIUS 桌面工作台"+Environment.NewLine,Encoding.UTF8);
            var si=new ProcessStartInfo(Path.Combine(python,"python.exe"),"-I -B -u -X utf8 "+Quote(script)+" --parent-stdin --data "+Quote(data)+(cpu?" --cpu":"")+(vision?"":" --demo")+(gateway?" --gateway":"")) {
                WorkingDirectory=Path.Combine(root,"app"),UseShellExecute=false,CreateNoWindow=true,
                RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true,
                StandardOutputEncoding=Encoding.UTF8,StandardErrorEncoding=Encoding.UTF8
            };
            si.EnvironmentVariables["PATH"]=python+";"+Path.Combine(python,"Library","bin")+";"+Environment.GetEnvironmentVariable("PATH");
            foreach(string key in new[]{"PYTHONPATH","PYTHONHOME","CONDA_PREFIX","CONDA_DEFAULT_ENV","VIRTUAL_ENV","CUDA_PATH","CUDA_HOME"})
                si.EnvironmentVariables.Remove(key);
            worker=new Process{StartInfo=si,EnableRaisingEvents=true};
            worker.ErrorDataReceived+=(sender,e)=>{if(e.Data!=null) Log(e.Data);};
            worker.OutputDataReceived+=(sender,e)=>{
                if(e.Data==null)return;Log(e.Data);
                if(!e.Data.StartsWith("RADIUS_READY|",StringComparison.Ordinal))return;
                string[] fields=e.Data.Split('|');Uri address;
                if(fields.Length!=3 || !Uri.TryCreate(fields[1],UriKind.Absolute,out address) ||
                   address.Scheme!="http" || address.Host!="127.0.0.1")return;
                OnUI(()=>{origin=address.GetLeftPart(UriPartial.Authority);status.Text="工作台已就绪";
                    details.Text="本机工作台  "+origin+Environment.NewLine+(fields[2]=="0"?"可使用模拟定位。":"GPS 接收器  127.0.0.1:"+fields[2])+(cpu?"   ·   CPU 模式":"");
                    open.Enabled=training.Enabled=true;if(!quiet)OpenPage("/");});
            };
            worker.Exited+=(s,e)=>OnUI(()=>{origin=null;open.Enabled=training.Enabled=false;status.Text="服务已停止";details.Text="可打开「数据与日志」查看 logs\\desktop.log，再重新启动。";});
            worker.Start();job.Add(worker);worker.BeginErrorReadLine();worker.BeginOutputReadLine();
        } catch(Exception e) {Log(e.ToString());status.Text="启动未完成";details.Text=e.Message;}
    }
    private void OpenPage(string page) {
        if(origin==null)return;
        string url=origin+page;
        try {
            foreach(var basePath in new[]{Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles)}) {
                string edge=Path.Combine(basePath,"Microsoft","Edge","Application","msedge.exe");
                if(File.Exists(edge)){Process.Start(new ProcessStartInfo(edge,"--app="+Quote(url)+" --no-first-run"){UseShellExecute=false});return;}
            }
            Process.Start(new ProcessStartInfo(url){UseShellExecute=true});
        } catch(Exception e) {details.Text="请在本机浏览器打开 "+url;Log(e.Message);}
    }
    protected override void OnFormClosing(FormClosingEventArgs e) {
        closing=true;timer.Stop();
        try {
            if(worker!=null && !worker.HasExited){
                worker.StandardInput.WriteLine("stop");worker.StandardInput.Close();
                if(!worker.WaitForExit(6500))worker.Kill();
            }
        }catch(InvalidOperationException){}catch(IOException){}finally{job.Dispose();}
        base.OnFormClosing(e);
    }
}
