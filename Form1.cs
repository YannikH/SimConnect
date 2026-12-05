using DcsBiosListener;
using Microsoft.Web.WebView2.Core;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Data;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Security.Policy;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace DCSBiosTRC
{
    // The main window. It has no native title bar: the page draws its own (StatusBar.tsx), marks it
    // `app-region: drag` so Windows treats it as the caption, and sends WindowCommand messages for
    // its minimize / maximize / close buttons. The resizable frame stays, so resizing, Aero Snap
    // and the drop shadow still work.
    public partial class Form1 : Form
    {
        // Height of the strip above the page that resizes the window from its top edge. Windows
        // has no invisible top border once the caption is gone, and the page covers the rest.
        private const int TopResizeStrip = 4;

        private Director _director;
        private bool? _sentMaximized;
        public event EventHandler<WebviewDataEventArgs> WebDataReceived;
        public event EventHandler<CoreWebView2> WebViewLoaded;
        public Form1(Director director)
        {
            _director = director;
            InitializeComponent();
            UpdateFrameLayout();
        }

        private void webView21_Click(object sender, EventArgs e)
        {

        }

        private async void webView_CoreWebView2InitializationCompleted(object sender, Microsoft.Web.WebView2.Core.CoreWebView2InitializationCompletedEventArgs e)
        {
            await webView.EnsureCoreWebView2Async();
            string folder = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "dist");
            webView.CoreWebView2.SetVirtualHostNameToFolderMapping(
                "dcs.trc",
                folder, // @"C:\Work\SimConnect\ui\dist",
                CoreWebView2HostResourceAccessKind.Allow
            );
            // Lets the page's title bar (`app-region: drag`) move the window. Applies from the next navigation.
            webView.CoreWebView2.Settings.IsNonClientRegionSupportEnabled = true;

            string url = "https://dcs.trc/index.html";
#if DEBUG
            url = "http://localhost:5173";
#endif
            if (webView != null && webView.CoreWebView2 != null)
            {
                WebViewLoaded.Invoke(this, webView.CoreWebView2);
                webView.CoreWebView2.Navigate(url);
            }
        }

        private void webView_WebMessageReceived(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            if (webView != null && webView.CoreWebView2 != null)
            {
                WebViewLoaded.Invoke(this, webView.CoreWebView2);
                var obj = JObject.Parse(e.WebMessageAsJson);
                string type = obj["type"].Value<string>();
                if (type == "WindowCommand")
                {
                    HandleWindowCommand(obj["data"]?["command"]?.Value<string>());
                    return;
                }
                if (type == "PageLoaded")
                {
                    SendWindowState(force: true);
                }
                WebDataReceived.Invoke(this, new WebviewDataEventArgs(type, obj));
            }
        }

        // ---- Custom title bar ----------------------------------------------------------------

        private void HandleWindowCommand(string command)
        {
            switch (command)
            {
                case "minimize":
                    WindowState = FormWindowState.Minimized;
                    break;
                case "toggleMaximize":
                    WindowState = WindowState == FormWindowState.Maximized ? FormWindowState.Normal : FormWindowState.Maximized;
                    break;
                case "close":
                    Close();
                    break;
            }
        }

        // Tells the page whether the window is maximized, so its button shows maximize or restore.
        private void SendWindowState(bool force)
        {
            bool maximized = WindowState == FormWindowState.Maximized;
            if (!force && _sentMaximized == maximized) return;
            _sentMaximized = maximized;
            webView?.CoreWebView2?.ExecuteScriptAsync($"window.appWindow?.onState({{\"maximized\":{(maximized ? "true" : "false")}}})");
        }

        // The top resize strip only makes sense while the window can be resized.
        private void UpdateFrameLayout()
        {
            int strip = WindowState == FormWindowState.Normal ? LogicalToDeviceUnits(TopResizeStrip) : 0;
            if (Padding.Top != strip) Padding = new Padding(0, strip, 0, 0);
        }

        protected override void OnResize(EventArgs e)
        {
            base.OnResize(e);
            UpdateFrameLayout();
            // Minimizing is not a state the page shows; keep the last maximized/normal state.
            if (WindowState != FormWindowState.Minimized) SendWindowState(force: false);
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            // Re-run WM_NCCALCSIZE now that WndProc removes the caption.
            SetWindowPos(Handle, IntPtr.Zero, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED);
        }

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == WM_NCCALCSIZE && m.WParam != IntPtr.Zero)
            {
                // Let Windows lay out the frame, then give the caption and top border to the client
                // area. Left, right and bottom keep their (invisible) resize borders.
                var before = (NCCALCSIZE_PARAMS)Marshal.PtrToStructure(m.LParam, typeof(NCCALCSIZE_PARAMS));
                base.WndProc(ref m);
                var after = (NCCALCSIZE_PARAMS)Marshal.PtrToStructure(m.LParam, typeof(NCCALCSIZE_PARAMS));
                after.rgrc0.Top = before.rgrc0.Top;
                // A maximized window hangs over the screen edge by its border thickness; the side
                // borders already allow for it, so take the same amount off the top.
                if (IsZoomed(Handle)) after.rgrc0.Top += after.rgrc0.Left - before.rgrc0.Left;
                Marshal.StructureToPtr(after, m.LParam, false);
                m.Result = IntPtr.Zero;
                return;
            }
            if (m.Msg == WM_NCHITTEST)
            {
                base.WndProc(ref m);
                // The page covers everything but the top strip, so only the strip reaches here.
                if ((int)m.Result == HTCLIENT && WindowState == FormWindowState.Normal)
                {
                    long lParam = m.LParam.ToInt64();
                    Point p = PointToClient(new Point(unchecked((short)lParam), unchecked((short)(lParam >> 16))));
                    if (p.Y < Padding.Top)
                    {
                        int corner = LogicalToDeviceUnits(16);
                        m.Result = (IntPtr)(p.X < corner ? HTTOPLEFT : p.X >= ClientSize.Width - corner ? HTTOPRIGHT : HTTOP);
                    }
                }
                return;
            }
            base.WndProc(ref m);
        }

        private const int WM_NCCALCSIZE = 0x0083;
        private const int WM_NCHITTEST = 0x0084;
        private const int HTCLIENT = 1;
        private const int HTTOP = 12;
        private const int HTTOPLEFT = 13;
        private const int HTTOPRIGHT = 14;
        private const uint SWP_NOSIZE = 0x0001;
        private const uint SWP_NOMOVE = 0x0002;
        private const uint SWP_NOZORDER = 0x0004;
        private const uint SWP_NOACTIVATE = 0x0010;
        private const uint SWP_FRAMECHANGED = 0x0020;

        [StructLayout(LayoutKind.Sequential)]
        private struct RECT { public int Left, Top, Right, Bottom; }

        [StructLayout(LayoutKind.Sequential)]
        private struct NCCALCSIZE_PARAMS
        {
            public RECT rgrc0, rgrc1, rgrc2;
            public IntPtr lppos;
        }

        [DllImport("user32.dll")]
        private static extern bool IsZoomed(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int x, int y, int cx, int cy, uint flags);
    }
    public class WebviewDataEventArgs : EventArgs
    {
        public string Type { get; }
        public string Data { get; }

        public JObject Message { get; }

        public WebviewDataEventArgs(string type, JObject message)
        {
            Type = type;
            Message = message;
        }
    }
}
