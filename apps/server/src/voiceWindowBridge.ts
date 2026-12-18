// Compiled in the short-lived helper so the desktop bundle needs no separate executable.
// Only the JSON on stdin varies. Screenshots stay in memory.
export const windowTypes = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -ReferencedAssemblies System.Drawing,System.Windows.Forms -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Windows.Forms;

public static class VoiceWindow {
  const string U = "user32.dll";
  const int GA_ROOT = 2, GWL_STYLE = -16, WS_CHILD = 0x40000000, ES_PASSWORD = 32, ES_READONLY = 2048;
  const int PW_CLIENTONLY = 1, PW_RENDERFULLCONTENT = 2;
  const int WM_DOWN = 0x201, WM_UP = 0x202, WM_DOUBLE = 0x203, WM_WHEEL = 0x20A, EM_REPLACESEL = 0xC2;
  static readonly IntPtr Zero = IntPtr.Zero;
  delegate bool Visit(IntPtr window, IntPtr arg);
  [StructLayout(LayoutKind.Sequential)]
  struct Gui {
    public int size, flags;
    public IntPtr active, focus, capture, menu, move, caret;
    public Rectangle rect;
  }
  [DllImport(U)] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
  [DllImport(U)] static extern bool EnumWindows(Visit callback, IntPtr arg);
  [DllImport(U)] static extern int GetWindowThreadProcessId(IntPtr h, out int pid);
  [DllImport(U)] static extern bool GetGUIThreadInfo(int thread, ref Gui info);
  [DllImport(U)] static extern IntPtr GetAncestor(IntPtr h, int flag);
  [DllImport(U)] static extern bool IsWindowVisible(IntPtr h);
  [DllImport(U)] static extern bool IsWindowEnabled(IntPtr h);
  [DllImport(U)] static extern bool IsIconic(IntPtr h);
  [DllImport(U)] static extern bool GetWindowDisplayAffinity(IntPtr h, out uint affinity);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int attribute, out int value, int size);
  [DllImport(U, CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int count);
  [DllImport(U, CharSet=CharSet.Unicode)] static extern int GetWindowTextLength(IntPtr h);
  [DllImport(U, CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int count);
  [DllImport(U)] static extern int GetWindowLong(IntPtr h, int index);
  [DllImport(U)] static extern bool GetClientRect(IntPtr h, out Rectangle rect);
  [DllImport(U)] static extern bool GetWindowRect(IntPtr h, out Edges rect);
  [StructLayout(LayoutKind.Sequential)] struct Edges { public int left, top, right, bottom; }
  [DllImport(U)] static extern IntPtr WindowFromPoint(Point p);
  [DllImport(U)] static extern bool PrintWindow(IntPtr h, IntPtr dc, int flags);
  [DllImport(U)] static extern IntPtr ChildWindowFromPointEx(IntPtr h, Point point, int flags);
  [DllImport(U)] static extern bool ClientToScreen(IntPtr h, ref Point point);
  [DllImport(U)] static extern bool ScreenToClient(IntPtr h, ref Point point);
  [DllImport(U, CharSet=CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr h, int message, IntPtr w, IntPtr l, int flags, int ms, out IntPtr result);

  static int Pid(IntPtr h) {
    int pid;
    return GetWindowThreadProcessId(h, out pid) == 0 ? 0 : pid;
  }
  static string Id(IntPtr h) { return Pid(h) + "-" + h.ToInt64(); }

  static string Title(IntPtr h) {
    int cloaked;
    uint affinity;
    if (h == Zero || GetAncestor(h, GA_ROOT) != h || !IsWindowVisible(h) || !IsWindowEnabled(h) || IsIconic(h)
        || DwmGetWindowAttribute(h, 14, out cloaked, 4) != 0 || cloaked != 0
        || (GetWindowDisplayAffinity(h, out affinity) && affinity != 0)) return null;
    int length = GetWindowTextLength(h);
    if (length <= 0 || length > 32767) return null;
    var title = new StringBuilder(length + 2);
    int copied = GetWindowText(h, title, title.Capacity);
    if (copied <= 0 || copied > length) return null;
    try {
      using(var proc = Process.GetProcessById(Pid(h))) {
        string name = proc.ProcessName;
        string label = name + " - " + title;
        if (name.StartsWith("tauri-app", StringComparison.OrdinalIgnoreCase)
            || label.IndexOf("foundation", StringComparison.OrdinalIgnoreCase) >= 0) return null;
        return label;
      }
    } catch (Exception) { return null; }
  }

  static string DisplayTitle(string label) { return label.Length <= 320 ? label : label.Substring(0,320); }

  static IntPtr Focus(IntPtr root) {
    int pid;
    int thread = GetWindowThreadProcessId(root, out pid);
    var gui = new Gui { size = Marshal.SizeOf(typeof(Gui)) };
    return thread != 0 && GetGUIThreadInfo(thread, ref gui) && GetAncestor(gui.focus, GA_ROOT) == root ? gui.focus : Zero;
  }

  public static string Stamp(Bitmap pixels, string identity) {
    using(var raw = new MemoryStream())
    using(var hash = SHA256.Create()) {
      pixels.Save(raw, ImageFormat.Bmp);
      // A protected or unsupported app may report success without drawing a single pixel.
      var bytes = raw.GetBuffer();
      int p = BitConverter.ToInt32(bytes, 10);
      while (p < raw.Length && bytes[p] == 0) p++;
      if (p == raw.Length) return null;
      var id = Encoding.UTF8.GetBytes(identity);
      raw.Write(id, 0, id.Length);
      return BitConverter.ToString(hash.ComputeHash(raw.GetBuffer(), 0, (int)raw.Length)).Replace("-", "");
    }
  }
  public static object Preview(Bitmap pixels, string title, string stamp) {
    double scale = Math.Min(1, 1280d / Math.Max(pixels.Width, pixels.Height));
    using(var view = new Bitmap(pixels, (int)(pixels.Width*scale), (int)(pixels.Height*scale)))
    using(var jpg = new MemoryStream()) {
      view.Save(jpg, ImageFormat.Jpeg);
      return new { title = DisplayTitle(title), stamp, width = view.Width, height = view.Height,
        image = "data:image/jpeg;base64," + Convert.ToBase64String(jpg.GetBuffer(), 0, (int)jpg.Length) };
    }
  }

  // A check can see changed pixels, but only inside the original app and exact client rectangle.
  public static string AreaIdentity(string id, string title, Size size, Rectangle box) {
    var identity = String.Join(":", id, size.Width, size.Height, box.X, box.Y, box.Width, box.Height, title);
    using(var hash = SHA256.Create())
      return BitConverter.ToString(hash.ComputeHash(Encoding.UTF8.GetBytes(identity))).Replace("-", "");
  }
  public static object AreaPreview(Bitmap pixels, Rectangle box, string title, string stamp) {
    using (var crop = pixels.Clone(box, pixels.PixelFormat)) return Preview(crop, title, stamp);
  }

  // The overlay reads no pixels. Only after release do we resolve one supported window.
  sealed class Picker : Form {
    Point anchor;
    bool dragging;
    public Rectangle Selection;
    public Picker() {
      StartPosition = FormStartPosition.Manual;
      FormBorderStyle = FormBorderStyle.None;
      Bounds = SystemInformation.VirtualScreen;
      TopMost = true;
      ShowInTaskbar = false;
      Cursor = Cursors.Cross;
      BackColor = SystemColors.ControlText;
      Opacity = 0.32;
      DoubleBuffered = true;
      KeyDown += (s, e) => { if (e.KeyCode == Keys.Escape) CancelDrag(); };
      MouseCaptureChanged += (s, e) => { if (dragging && !Capture) CancelDrag(); };
      MouseDown += (s, e) => {
        if (e.Button != MouseButtons.Left) { CancelDrag(); return; }
        anchor = e.Location; dragging = true; Capture = true;
        if (!Capture) CancelDrag();
      };
      MouseMove += (s, e) => { if (dragging) Draw(e.Location); };
      MouseUp += (s, e) => {
        if (!dragging) return;
        if (e.Button != MouseButtons.Left) { CancelDrag(); return; }
        // WinForms normally releases capture just after MouseUp.
        dragging = false;
        Draw(e.Location);
        Selection = RectangleToScreen(Selection);
        DialogResult = DialogResult.OK;
      };
    }
    void CancelDrag() {
      dragging = false;
      DialogResult = DialogResult.Cancel;
    }
    void Draw(Point end) {
      Selection = new Rectangle(Math.Min(anchor.X,end.X), Math.Min(anchor.Y,end.Y),
        Math.Abs(end.X-anchor.X), Math.Abs(end.Y-anchor.Y));
      Invalidate();
    }
    protected override void OnPaint(PaintEventArgs e) {
      if (!dragging) return;
      e.Graphics.FillRectangle(SystemBrushes.Window, Selection);
      e.Graphics.DrawRectangle(SystemPens.Highlight, Selection);
    }
  }

  public static Rectangle Crop(Size source, Size preview, Rectangle box) {
    if (preview.Width < 1 || preview.Height < 1 || box.Width < 8 || box.Height < 8 ||
        !new Rectangle(Point.Empty, preview).Contains(box)) return Rectangle.Empty;
    // Round inward so a scaled preview can never address a pixel outside the selection.
    return Rectangle.FromLTRB((int)Math.Ceiling(box.X*source.Width/(double)preview.Width),
      (int)Math.Ceiling(box.Y*source.Height/(double)preview.Height),
      box.Right*source.Width/preview.Width, box.Bottom*source.Height/preview.Height);
  }

  public static object Run(string op, string id, string expected, string kind, double x, double y, string text, Rectangle box, Size preview) {
    if (SetThreadDpiAwarenessContext(new IntPtr(-4)) == Zero) return "blocked";
    if (op == "list") {
      var list = new List<object>();
      EnumWindows(delegate(IntPtr h, IntPtr unused) {
        var title = Title(h);
        if (title != null) list.Add(new { id = Id(h), title = DisplayTitle(title) });
        return list.Count < 100;
      }, Zero);
      return list.ToArray();
    }

    if (op == "pick") {
      using(var overlay = new Picker()) {
        if (overlay.ShowDialog() != DialogResult.OK) return "cancel";
        box = overlay.Selection;
      }
      if (box.Width < 8 || box.Height < 8) return "outside";
      var h = GetAncestor(WindowFromPoint(box.Location), GA_ROOT);
      if (Title(h) == null) return "outside";
      foreach(var p in new [] { new Point(box.Right-1, box.Top), new Point(box.Left, box.Bottom-1),
        new Point(box.Right-1, box.Bottom-1), new Point(box.Left+box.Width/2, box.Top+box.Height/2) })
        if (GetAncestor(WindowFromPoint(p), GA_ROOT) != h) return "outside";
      var start = box.Location;
      if (!ScreenToClient(h, ref start)) return "outside";
      box.Location = start;
      id = Id(h);
    }
    var root = new IntPtr(Int64.Parse(id.Split('-')[1]));
    if (Id(root) != id) return "changed";
    string label = Title(root);
    Rectangle area;
    if (label == null || !GetClientRect(root, out area) || area.Width < 16 || area.Height < 16 ||
        area.Width > 8192 || area.Height > 8192 || area.Width * area.Height > 16777216) return "blocked";
    if (op == "region") box = Crop(area.Size, preview, box);
    bool clipped = op == "pick" || op == "region" || op == "refresh" || !box.IsEmpty;
    if (clipped && (box.Width < 8 || box.Height < 8 || !area.Contains(box))) return "outside";
    var identity = clipped ? AreaIdentity(id, label, area.Size, box) : "ok";
    if (op == "refresh" && identity != expected) return "changed";
    var focus = Focus(root);
    using(var pixels = new Bitmap(area.Width, area.Height, PixelFormat.Format24bppRgb)) {
      using(var g = Graphics.FromImage(pixels)) {
        var dc = g.GetHdc();
        try { if (!PrintWindow(root, dc, PW_CLIENTONLY | PW_RENDERFULLCONTENT)) return "blocked"; }
        finally { g.ReleaseHdc(dc); }
      }
      string stamp = Stamp(pixels, id + ":" + focus + ":" + label);
      if (stamp == null) return "blocked";
      Rectangle now;
      if (Id(root) != id || Focus(root) != focus || !GetClientRect(root, out now) || now != area || Title(root) != label) return "changed";
      if (op == "capture") return Preview(pixels, label, stamp);
      if (op == "refresh") return AreaPreview(pixels, box, label, stamp);
      if (op == "region" && stamp != expected) return "changed";
      if (op == "region" || op == "pick") {
        return new { windowId = id, frame = AreaPreview(pixels, box, label, stamp),
          bounds = new { x = box.X, y = box.Y, width = box.Width, height = box.Height } };
      }
      if (op != "act" || stamp != expected) return "changed";
    }

    if (kind == "type") {
      if (clipped) {
        Edges edges;
        Point origin = box.Location;
        if (!ClientToScreen(root, ref origin) || !GetWindowRect(focus, out edges) ||
          !new Rectangle(origin,box.Size).Contains(Rectangle.FromLTRB(edges.left,edges.top,edges.right,edges.bottom))) return "field";
      }
      var name = new StringBuilder(128);
      if (focus == Zero || GetClassName(focus, name, name.Capacity) == 0 ||
          !CanType(name.ToString(), GetWindowLong(focus, GWL_STYLE), text)) return "field";
      var ptr = Marshal.StringToHGlobalUni(text);
      try { Send(root, focus, EM_REPLACESEL, 1, ptr); }
      finally { Marshal.FreeHGlobal(ptr); }
      return identity;
    }
    if (kind != "click" && kind != "double" && kind != "scrollUp" && kind != "scrollDown") return "blocked";
    var screen = Pixel(clipped ? box.Size : area.Size, x, y);
    if (clipped) screen.Offset(box.Location);
    if (!ClientToScreen(root, ref screen)) return "changed";
    var target = root;
    Point at;
    for (;;) {
      at = screen;
      if (!ScreenToClient(target, ref at)) return "changed";
      var next = ChildWindowFromPointEx(target, at, 1 | 4);
      if (next == target) break;
      if (next == Zero || GetAncestor(next, GA_ROOT) != root) return "changed";
      target = next;
    }
    if (kind == "scrollUp" || kind == "scrollDown") {
      Send(root, target, WM_WHEEL, (kind == "scrollUp" ? 120 : -120) << 16, Pack(screen));
    } else {
      var point = Pack(at);
      Send(root, target, WM_DOWN, 1, point);
      Send(root, target, WM_UP, 0, point);
      if (kind == "double") {
        Send(root, target, WM_DOUBLE, 1, point);
        Send(root, target, WM_UP, 0, point);
      }
    }
    return identity;
  }

  public static bool CanType(string name, int style, string value) {
    if (name != "Edit" || (style & (WS_CHILD | ES_PASSWORD | ES_READONLY)) != WS_CHILD ||
        String.IsNullOrEmpty(value) || value.Length > 256) return false;
    foreach(char c in value) if (Char.IsControl(c) || c == '\u2028' || c == '\u2029') return false;
    return true;
  }
  public static Point Pixel(Size size, double x, double y) {
    if (!(x >= 0 && x < 1 && y >= 0 && y < 1)) throw new ArgumentOutOfRangeException();
    return new Point((int)(size.Width*x), (int)(size.Height*y));
  }
  static IntPtr Pack(Point p) {
    if (p.X < -32768 || p.X > 32767 || p.Y < -32768 || p.Y > 32767) throw new ArgumentOutOfRangeException();
    return new IntPtr((p.Y << 16) | (p.X & 65535));
  }

  static void Send(IntPtr root, IntPtr target, int message, int w, IntPtr l) {
    IntPtr result;
    if (GetAncestor(target, GA_ROOT) != root || Pid(target) != Pid(root) || !IsWindowVisible(target) ||
        !IsWindowEnabled(target) || SendMessageTimeout(target, message, new IntPtr(w), l, 0x23, 750, out result) == Zero)
      throw new InvalidOperationException();
  }
}
'@
`;

export const windowBridge = windowTypes + `
$reader = [IO.StreamReader]::new([Console]::OpenStandardInput())
while ($null -ne ($line = $reader.ReadLine())) {
  $r = ConvertFrom-Json -InputObject $line
  $box = [Drawing.Rectangle]::new([int]$r.bounds.x, [int]$r.bounds.y, [int]$r.bounds.width, [int]$r.bounds.height)
  $preview = [Drawing.Size]::new([int]$r.width, [int]$r.height)
  $result = [VoiceWindow]::Run($r.op, $r.id, $r.stamp, $r.step.kind, $r.step.x, $r.step.y, $r.step.text, $box, $preview)
  [Console]::WriteLine((ConvertTo-Json -InputObject $result -Compress))
  $result = $r = $line = $null
}
`;
