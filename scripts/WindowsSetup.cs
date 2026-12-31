using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Glyph Invasion Windows Setup")]
[assembly: AssemblyProduct("Glyph Invasion")]

internal static class Setup {
    const string Title = "활자침공 · Glyph Invasion";
    const string Name = "GlyphInvasion";
    const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    const string ApprovedKey = @"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run";
    const string RemoveKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\GlyphInvasion";
    const string Marker = ".glyph-invasion-install";
    static readonly string Parent = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs");
    static readonly string Root = Path.Combine(Parent, "Glyph Invasion");
    static readonly string Exe = Path.Combine(Root, "app", "GlyphInvasion.exe");
    static readonly string Uninstaller = Path.Combine(Root, "Uninstall.exe");
    static readonly string Shortcut = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "Glyph Invasion.lnk");

    [STAThread]
    static int Main(string[] args) {
        Application.EnableVisualStyles();
        try {
#if UNINSTALLER
            Uninstall(args);
#else
            if (!Environment.Is64BitOperatingSystem) throw new InvalidOperationException("Windows x64 is required.");
            Install();
#endif
            return 0;
        } catch (Exception e) {
            MessageBox.Show(e.Message, Title, MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }

    static string Quote(string value) { return "\"" + value + "\""; }
    static bool Owned(string directory) {
        return Directory.Exists(directory) && File.Exists(Path.Combine(directory, Marker)) &&
            File.ReadAllText(Path.Combine(directory, Marker)) == Name;
    }
    static void CheckTree(string directory) {
        if ((File.GetAttributes(directory) & FileAttributes.ReparsePoint) != 0)
            throw new IOException("Unexpected directory link: " + directory);
        foreach (string entry in Directory.GetFileSystemEntries(directory)) {
            FileAttributes attr = File.GetAttributes(entry);
            if ((attr & FileAttributes.ReparsePoint) != 0) throw new IOException("Unexpected file link: " + entry);
            if ((attr & FileAttributes.Directory) != 0) CheckTree(entry);
        }
    }
    static void DeleteOwned(string directory) {
        if (!Directory.Exists(directory)) return;
        string full = Path.GetFullPath(directory);
        if (!String.Equals(Path.GetDirectoryName(full), Path.GetFullPath(Parent), StringComparison.OrdinalIgnoreCase) || !Owned(full))
            throw new IOException("Not a recognized Glyph Invasion installation directory.");
        CheckTree(full);
        Directory.Delete(full, true);
    }
    static void EnsureClosed() {
        foreach (Process process in Process.GetProcessesByName("GlyphInvasion")) {
            using (process) {
                try { if (String.Equals(process.MainModule.FileName, Exe, StringComparison.OrdinalIgnoreCase))
                    throw new InvalidOperationException("트레이에서 활자침공을 종료한 후 다시 시도해 주세요.\nQuit Glyph Invasion from the tray and try again."); }
                catch (System.ComponentModel.Win32Exception) { }
                catch (InvalidOperationException e) { if (e.Message.Contains("Glyph Invasion")) throw; }
            }
        }
    }
    static void SetStartup(bool enabled, bool resetApproval) {
        using (RegistryKey key = Registry.CurrentUser.CreateSubKey(RunKey)) {
            if (enabled) key.SetValue(Name, Quote(Exe) + " --autostart", RegistryValueKind.String);
            else key.DeleteValue(Name, false);
        }
        if (resetApproval) using (RegistryKey key = Registry.CurrentUser.OpenSubKey(ApprovedKey, true)) {
            if (key != null) key.DeleteValue(Name, false);
        }
    }
    static void CreateShortcut() {
        Type type = Type.GetTypeFromProgID("WScript.Shell");
        dynamic shell = Activator.CreateInstance(type);
        dynamic link = shell.CreateShortcut(Shortcut);
        try {
            link.TargetPath = Exe;
            link.WorkingDirectory = Path.GetDirectoryName(Exe);
            link.IconLocation = Path.Combine(Root, "app", "GlyphInvasion.ico") + ",0";
            link.Description = Title;
            link.Save();
        } finally { Marshal.FinalReleaseComObject(link); Marshal.FinalReleaseComObject(shell); }
    }
    static void RegisterUninstall() {
        using (RegistryKey key = Registry.CurrentUser.CreateSubKey(RemoveKey)) {
            key.SetValue("DisplayName", Title);
            key.SetValue("DisplayVersion", Assembly.GetExecutingAssembly().GetName().Version.ToString(3));
            key.SetValue("InstallLocation", Root);
            key.SetValue("DisplayIcon", Path.Combine(Root, "app", "GlyphInvasion.ico"));
            key.SetValue("UninstallString", Quote(Uninstaller));
            key.SetValue("NoModify", 1, RegistryValueKind.DWord);
            key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
        }
    }
    static void Install() {
        bool upgrade = Directory.Exists(Root);
        if (upgrade && !Owned(Root)) throw new IOException("Installation directory already exists but is not owned by Glyph Invasion: " + Root);
        string description = upgrade ? "기존 게임을 업데이트합니다. 저장 데이터와 자동 실행 설정을 유지합니다.\nUpdate the existing game. Save data and startup settings are preserved."
            : "현재 Windows 계정에 활자침공을 설치합니다.\nInstall Glyph Invasion for the current Windows account.\n\nWindows 로그인 시 자동 실행됩니다. 트레이 메뉴에서 해제할 수 있습니다.\nRuns at Windows sign-in by default. You can disable it from the tray menu.";
        string version = Assembly.GetExecutingAssembly().GetName().Version.ToString(3);
        if (MessageBox.Show(description + "\n\n" + Root, Title + " v" + version, MessageBoxButtons.OKCancel, MessageBoxIcon.Information) != DialogResult.OK) return;
        EnsureClosed();
        if (upgrade) CheckTree(Root);
        Directory.CreateDirectory(Parent);
        // Never follow an existing installation directory link.
        if ((File.GetAttributes(Parent) & FileAttributes.ReparsePoint) != 0) throw new IOException("Unexpected Programs directory link.");
        string stage = Path.Combine(Parent, ".GlyphInvasion-stage-" + Guid.NewGuid().ToString("N"));
        string backup = Path.Combine(Parent, ".GlyphInvasion-backup-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(stage);
        File.WriteAllText(Path.Combine(stage, Marker), Name);
        bool moved = false;
        try {
            using (Stream payload = Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip"))
            using (ZipArchive zip = new ZipArchive(payload, ZipArchiveMode.Read)) {
                string prefix = Path.GetFullPath(stage) + Path.DirectorySeparatorChar;
                foreach (ZipArchiveEntry entry in zip.Entries) {
                    string target = Path.GetFullPath(Path.Combine(stage, entry.FullName));
                    if (!target.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)) throw new IOException("Invalid installation archive path.");
                    if (String.IsNullOrEmpty(entry.Name)) Directory.CreateDirectory(target);
                    else { Directory.CreateDirectory(Path.GetDirectoryName(target)); entry.ExtractToFile(target); }
                }
            }
            if (!File.Exists(Path.Combine(stage, "app", "GlyphInvasion.exe")) || !File.Exists(Path.Combine(stage, "Uninstall.exe"))) throw new IOException("Incomplete installation archive.");
            if (upgrade) { Directory.Move(Root, backup); moved = true; }
            try { Directory.Move(stage, Root); }
            catch { if (moved) Directory.Move(backup, Root); throw; }
            RegisterUninstall();
            CreateShortcut();
            if (!upgrade) SetStartup(true, true);
            if (moved) DeleteOwned(backup);
        } finally { if (Directory.Exists(stage)) DeleteOwned(stage); }
        if (MessageBox.Show("설치가 완료되었습니다. 지금 실행할까요?\nInstallation complete. Launch now?", Title, MessageBoxButtons.YesNo, MessageBoxIcon.Information) == DialogResult.Yes)
            Process.Start(Exe);
    }
    static void Uninstall(string[] args) {
        if (!Owned(Root)) throw new IOException("Glyph Invasion installation was not found.");
        CheckTree(Root);
        if (args.Length==2 && args[0]=="--remove") {
            string expected = Path.GetFullPath(Path.Combine(Path.GetTempPath(), "GlyphInvasion-remove-"));
            if (!Assembly.GetExecutingAssembly().Location.StartsWith(expected, StringComparison.OrdinalIgnoreCase)) throw new IOException("Invalid uninstall helper location.");
            int pid;
            if (Int32.TryParse(args[1], out pid)) {
                try { using (Process parent = Process.GetProcessById(pid)) { if (String.Equals(parent.MainModule.FileName, Uninstaller, StringComparison.OrdinalIgnoreCase)) parent.WaitForExit(10000); } }
                catch (ArgumentException) { }
            }
            EnsureClosed();
            SetStartup(false, true);
            // Keep village.json and language.json; require renewed consent after reinstall.
            string consent = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "taskbar-village", "input-consent.json");
            File.Delete(consent);
            DeleteOwned(Root);
            File.Delete(Shortcut);
            Registry.CurrentUser.DeleteSubKeyTree(RemoveKey, false);
            MessageBox.Show("삭제가 완료되었습니다. 마을 저장 데이터와 언어 설정은 유지됩니다.\nUninstalled. Village saves and language settings were kept.", Title);
            return;
        }
        if (MessageBox.Show("활자침공을 삭제하시겠습니까?\nRemove Glyph Invasion? Your village save will be kept.", Title, MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
        EnsureClosed();
        string helper = Path.Combine(Path.GetTempPath(), "GlyphInvasion-remove-" + Guid.NewGuid().ToString("N") + ".exe");
        File.Copy(Uninstaller, helper);
        Process.Start(helper, "--remove " + Process.GetCurrentProcess().Id);
    }
}
