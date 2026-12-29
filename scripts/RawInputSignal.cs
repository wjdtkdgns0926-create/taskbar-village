// Original Windows-only input adapter. No third-party hook library is linked.
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;
using System.Reflection;

[assembly: AssemblyTitle("Glyph Invasion Input Signal")]
[assembly: AssemblyProduct("Glyph Invasion")]
[assembly: AssemblyVersion("0.1.0.0")]

internal sealed class InputWindow : NativeWindow, IDisposable {
    const int WM_INPUT = 0xff, WM_CLOSE = 0x10;
    const uint RID_INPUT = 0x10000003, RIDEV_INPUTSINK = 0x100, RIDEV_REMOVE = 1;
    const int RIM_TYPEKEYBOARD = 1, RI_KEY_BREAK = 1;
    [StructLayout(LayoutKind.Sequential)]
    struct RawInputDevice { public ushort page, usage; public uint flags; public IntPtr target; }
    [StructLayout(LayoutKind.Sequential)]
    struct RawInputHeader { public uint type, size; public IntPtr device, param; }
    [DllImport("user32.dll", SetLastError=true)]
    static extern bool RegisterRawInputDevices(RawInputDevice[] devices, uint count, uint size);
    [DllImport("user32.dll", SetLastError=true)]
    static extern uint GetRawInputData(IntPtr input, uint command, IntPtr data, ref uint size, uint headerSize);
    [DllImport("user32.dll")]
    static extern bool PostMessage(IntPtr window, int message, IntPtr wParam, IntPtr lParam);
    static readonly int HeaderSize = Marshal.SizeOf(typeof(RawInputHeader));
    static readonly int KeyboardSize = HeaderSize + 16;
    // Account for the full RAWINPUT union and alignment, not just RAWKEYBOARD.
    static readonly int BufferSize = HeaderSize + 64;
    readonly byte[] zeros = new byte[BufferSize];
    readonly Stream output;
    IntPtr buffer = IntPtr.Zero;
    bool registered;
    public InputWindow(Stream outputStream) { output = outputStream; }
    public void Start() {
        // A hidden top-level window receives only registered keyboard raw input.
        CreateHandle(new CreateParams { Caption="Glyph Invasion Input Signal" });
        buffer = Marshal.AllocHGlobal(BufferSize);
        RawInputDevice d = new RawInputDevice { page=1, usage=6, flags=RIDEV_INPUTSINK, target=Handle };
        if (!RegisterRawInputDevices(new[] {d},1,(uint)Marshal.SizeOf(typeof(RawInputDevice))))
            throw new InvalidOperationException("Raw input registration failed.");
        registered = true;
        output.WriteByte((byte)'R'); output.Flush();
    }
    public void WatchParent(Stream input) {
        IntPtr window = Handle;
        Thread thread = new Thread(delegate() {
            try { input.ReadByte(); } catch (IOException) { }
            // EOF (including parent crash) or any explicit stop byte ends capture.
            PostMessage(window,WM_CLOSE,IntPtr.Zero,IntPtr.Zero);
        });
        thread.IsBackground=true; thread.Start();
    }
    protected override void WndProc(ref Message m) {
        if (m.Msg==WM_INPUT && registered) {
            bool released=false;
            try {
                uint size=(uint)BufferSize;
                uint received=GetRawInputData(m.LParam,RID_INPUT,buffer,ref size,(uint)HeaderSize);
                // Read the device type and release bit only. No character, virtual key,
                // scan code, modifiers, mouse event, or input timestamp is inspected.
                if (received>=(uint)KeyboardSize && received<=(uint)BufferSize && Marshal.ReadInt32(buffer)==RIM_TYPEKEYBOARD)
                    released=(Marshal.ReadInt16(buffer,HeaderSize+2)&RI_KEY_BREAK)!=0;
            } finally { Marshal.Copy(zeros,0,buffer,BufferSize); }
            if (released) {
                try { output.WriteByte((byte)'K'); output.Flush(); }
                catch (IOException) { Application.ExitThread(); }
            }
        } else if (m.Msg==WM_CLOSE) { Application.ExitThread(); m.Result=IntPtr.Zero; return; }
        base.WndProc(ref m);
    }
    public void Dispose() {
        if (registered) {
            RawInputDevice d=new RawInputDevice {page=1,usage=6,flags=RIDEV_REMOVE,target=IntPtr.Zero};
            RegisterRawInputDevices(new[] {d},1,(uint)Marshal.SizeOf(typeof(RawInputDevice)));
            registered=false;
        }
        if(buffer!=IntPtr.Zero){Marshal.Copy(zeros,0,buffer,BufferSize);Marshal.FreeHGlobal(buffer);buffer=IntPtr.Zero;}
        if(Handle!=IntPtr.Zero) DestroyHandle();
    }
    [STAThread]
    static int Main() {
        // Do not capture if launched independently from the game.
        if(!Console.IsInputRedirected || !Console.IsOutputRedirected) return 2;
        try {
            using(InputWindow window=new InputWindow(Console.OpenStandardOutput())) {
                window.Start(); window.WatchParent(Console.OpenStandardInput()); Application.Run();
            }
            return 0;
        } catch { return 1; } // Never log input or native event data.
    }
}
