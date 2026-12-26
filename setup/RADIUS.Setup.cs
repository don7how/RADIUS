// RADIUS online first-run bootstrapper for the unpacked release folder.
// SPDX-License-Identifier: AGPL-3.0-only
using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Windows.Forms;

internal static class Program
{
    [STAThread]
    private static int Main(string[] args)
    {
        string root = AppDomain.CurrentDomain.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar);
        string script = Path.Combine(root, "app", "scripts", "bootstrap_runtime.ps1");
        string python = Path.Combine(root, "engine", "python", "python.exe");
        string sentinel = Path.Combine(root, "engine", "runtime-ready.json");
        bool verify = Array.IndexOf(args, "--verify") >= 0;
        bool force = Array.IndexOf(args, "--repair") >= 0;
        try
        {
            if (verify || force || !File.Exists(python) || !File.Exists(sentinel))
            {
                if (!File.Exists(script)) throw new FileNotFoundException("找不到初始化脚本", script);
                StringBuilder quoted = new StringBuilder();
                quoted.Append("-NoLogo -NoProfile -ExecutionPolicy Bypass -File \"").Append(script).Append("\" -Root \"").Append(root).Append("\"");
                if (verify) quoted.Append(" -VerifyOnly");
                for (int i = 0; i + 1 < args.Length; i++)
                {
                    if (args[i] == "--proxy") quoted.Append(" -Proxy \"").Append(args[i + 1].Replace("\"", "")).Append("\"");
                }
                var info = new ProcessStartInfo("powershell.exe", quoted.ToString());
                info.UseShellExecute = false;
                info.WorkingDirectory = root;
                using (var child = Process.Start(info))
                {
                    child.WaitForExit();
                    if (child.ExitCode == 2)
                    {
                        MessageBox.Show("检查完成：部分运行组件尚未安装。\n重新运行本安装器即可自动下载。", "RADIUS 运行时检查", MessageBoxButtons.OK, MessageBoxIcon.Information);
                        return 0;
                    }
                    if (child.ExitCode != 0)
                    {
                        MessageBox.Show("运行时初始化未完成（退出码 " + child.ExitCode + "）。\n修复网络后重新运行本安装器即可续传，日志位于 %LOCALAPPDATA%\\RADIUS\\logs\\bootstrap.log。", "RADIUS 安装未完成", MessageBoxButtons.OK, MessageBoxIcon.Error);
                        return child.ExitCode;
                    }
                }
                if (verify) return 0;
            }
            string launcher = Path.Combine(root, "RADIUS.exe");
            if (!File.Exists(launcher)) throw new FileNotFoundException("找不到工作台启动器 RADIUS.exe", launcher);
            string launchArgs = "--vision";
            for (int i = 0; i + 1 < args.Length; i++) if (args[i] == "--proxy") launchArgs += " --proxy \"" + args[i + 1].Replace("\"", "") + "\"";
            Process.Start(new ProcessStartInfo(launcher, launchArgs) { UseShellExecute = false, WorkingDirectory = root });
            return 0;
        }
        catch (Exception ex)
        {
            MessageBox.Show(ex.Message, "RADIUS 启动失败", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }
}
