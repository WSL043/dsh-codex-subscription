// Compiled with the Windows .NET Framework compiler. No shell, keyboard injection,
// clipboard, desktop-wide screenshots, credential stores or private app endpoints.
using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Linq;
using System.Threading;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Drawing;
using System.Drawing.Imaging;
using System.Windows.Automation;
using System.Web.Script.Serialization;

static class DesktopBridge {
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, ExactSpelling=true)]
    static extern int GetPackageFamilyName(IntPtr process, ref uint length, StringBuilder name);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT rect);
    [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr h, IntPtr dc, uint flags);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint id);
    [DllImport("user32.dll")] static extern bool EnumWindows(Visit callback, IntPtr context);
    [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr h);
    delegate bool Visit(IntPtr window, IntPtr context);
    struct RECT { public int Left,Top,Right,Bottom; }
    static readonly JavaScriptSerializer json = new JavaScriptSerializer();
    static volatile bool cancelled;
    static string token;
    static int pid;
    static bool submitted;
    static int[] ownedStop;
    static readonly string[] stops = { "Stop", "Stop Skydive", "停止", "停止 Skydive", "停止する", "Stopp", "Detener", "Arrêter", "Parar", "Остановить" };
    static readonly string[] sends = { "Send", "Submit", "发送", "送信", "Senden", "Enviar", "Envoyer", "Отправить" };
    static void Reply(object value) { Console.WriteLine(json.Serialize(value)); }
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, int id);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode)]
    static extern bool QueryFullProcessImageName(IntPtr handle, uint flags, StringBuilder path, ref uint length);

    static bool Official(Process p) {
        IntPtr handle=IntPtr.Zero;
        try {
            using(var self=Process.GetCurrentProcess()) if(p.SessionId!=self.SessionId) return false;
            // PROCESS_QUERY_LIMITED_INFORMATION suffices for both identity checks.
            handle=OpenProcess(0x1000,false,p.Id);
            if(handle==IntPtr.Zero) return false;
            uint n=512,size=32768;
            var name=new StringBuilder((int)n);
            var path=new StringBuilder((int)size);
            return GetPackageFamilyName(handle,ref n,name)==0 &&
                name.ToString()=="OpenAI.Codex_2p2nqsd0c76g0" &&
                QueryFullProcessImageName(handle,0,path,ref size) &&
                path.ToString().EndsWith(@"\app\resources\skydive\Skydive.exe",StringComparison.OrdinalIgnoreCase);
        } catch {
            return false;
        } finally {
            if(handle!=IntPtr.Zero) CloseHandle(handle);
        }
    }
    static List<AutomationElement> Controls(ControlType type) {
        var matches=new List<AutomationElement>();
        var roots=AutomationElement.RootElement.FindAll(TreeScope.Children,
            new PropertyCondition(AutomationElement.ProcessIdProperty,pid));
        foreach (AutomationElement root in roots) {
            if(root.Current.IsOffscreen) continue;
            foreach (AutomationElement item in root.FindAll(TreeScope.Descendants,new PropertyCondition(AutomationElement.ControlTypeProperty,type))) {
                if (item.Current.ProcessId==pid && !item.Current.IsOffscreen && item.Current.IsEnabled && !item.Current.IsPassword)
                    matches.Add(item);
            }
        }
        return matches;
    }
    static AutomationElement Unique(List<AutomationElement> elements) {
        return elements.Count==1 ? elements[0] : null;
    }
    static AutomationElement Button(string[] names) {
        return Unique(Controls(ControlType.Button).Where(b=>names.Contains(b.Current.Name.Trim(),StringComparer.OrdinalIgnoreCase)).ToList());
    }
    static ValuePattern Composer() {
        var e=Unique(Controls(ControlType.Edit));
        object pattern;
        if(e==null || !e.TryGetCurrentPattern(ValuePattern.Pattern,out pattern)) return null;
        var v=(ValuePattern)pattern;
        return v.Current.IsReadOnly || v.Current.Value.Length!=0 ? null : v;
    }
    static bool Foreground() {
        uint owner;
        GetWindowThreadProcessId(GetForegroundWindow(),out owner);
        return owner==pid;
    }
    static bool Stop() {
        if(!submitted) return false;
        var stop=Button(stops);
        // Never press a replacement control from a later task.
        if(stop==null || ownedStop==null || !ownedStop.SequenceEqual(stop.GetRuntimeId())) return false;
        ((InvokePattern)stop.GetCurrentPattern(InvokePattern.Pattern)).Invoke();
        for(int i=0;i<10;i++){
            Thread.Sleep(125);
            if(Button(stops)==null && Composer()!=null) return true;
        }
        return false;
    }
    static string Receipt(string line, string id) {
        var match=Regex.Match(line??"", @"^[\s•*""'“”‘’「」『』\[\]()-]*"+Regex.Escape(id)+@"\s*[:：]\s*([^\r\n]{1,1600})\s*$");
        return match.Success ? match.Groups[1].Value.Trim().Trim('"','\'','“','”','‘','’','「','」') : "";
    }
    sealed class Target {
        public IntPtr handle;
        public int process;
        public long started;
        public bool Same(Target other) { return other!=null && handle==other.handle && process==other.process && started==other.started; }
    }
    // A named process with multiple visible document windows is ambiguous. Never guess.
    static Target FindWindow(string name) {
        var hits=new List<Target>();
        foreach (var p in Process.GetProcessesByName(Path.GetFileNameWithoutExtension(name))) using(p) {
            int pId;
            long pStarted;
            try {
                if(p.Id==pid || p.SessionId!=Process.GetCurrentProcess().SessionId) continue;
                pId=p.Id;
                pStarted=p.StartTime.ToUniversalTime().Ticks;
            } catch { continue; }
            EnumWindows(delegate(IntPtr h, IntPtr _) {
                uint owner;
                GetWindowThreadProcessId(h,out owner);
                if(owner==pId && IsWindowVisible(h) && !IsIconic(h) && GetWindowTextLength(h)>0)
                    hits.Add(new Target{handle=h,process=pId,started=pStarted});
                return true;
            },IntPtr.Zero);
        }
        return hits.Count==1?hits[0]:null;
    }
    static bool Capture(Target initial,string name,string file) {
        RECT r;
        if(!initial.Same(FindWindow(name)) || !GetWindowRect(initial.handle,out r)) return false;
        int w=r.Right-r.Left,h=r.Bottom-r.Top;
        if(w<=0 || h<=0 || w>8192 || h>8192 || (long)w*h>16000000) return false;
        using(var bitmap=new Bitmap(w,h,PixelFormat.Format24bppRgb)){
            using(var g=Graphics.FromImage(bitmap)){
                var dc=g.GetHdc();
                try { if(!PrintWindow(initial.handle,dc,2))return false; }
                finally {g.ReleaseHdc(dc);}
            }
            if(cancelled || !initial.Same(FindWindow(name)))return false;
            bool visible=false;
            for(int x=0;x<w && !visible;x+=8) for(int y=0;y<h;y+=8)
                if(bitmap.GetPixel(x,y).ToArgb()!=Color.Black.ToArgb()){visible=true;break;}
            if(!visible)return false;
            using(var output=new FileStream(file,FileMode.CreateNew,FileAccess.Write,FileShare.None))bitmap.Save(output,ImageFormat.Png);
        }
        return true;
    }
    static void Run(string action,string name,string file) {
        var matchingPids=new List<int>();
        foreach(var p in Process.GetProcessesByName("Skydive")) using(p) {
            if(Official(p)) matchingPids.Add(p.Id);
        }
        if(matchingPids.Count!=1){ Reply(new {state="unavailable",reason=matchingPids.Count==0?"not_running":"multiple_instances",composer=false,screen_access=false});return; }
        pid=matchingPids[0];
        // The DSH approval dialog may have focus. Never steal it.
        if(action=="await-focus") {
            for(int i=0;i<48 && !Foreground();i++) Thread.Sleep(250);
            action="status";
        }
        var busy=Button(stops)!=null;
        var edit=busy ? null : Composer();
        var ready=edit!=null && Foreground();
        if(action=="status") {
            Reply(new {state=busy?"working":ready?"idle":"unknown",reason=busy?"working":ready?"ready":edit==null?"composer_unavailable":"focus_required",composer=edit!=null,screen_access=false});
            return;
        }
        if(!ready || (action!="run" && action!="frame")) throw new InvalidOperationException();
        var target=action=="frame"?FindWindow(name):null;
        if(action=="frame" && target==null) {Reply(new {state="window_unavailable"});return;}
        var task=Console.ReadLine();
        if(String.IsNullOrWhiteSpace(task) || task.Length>800 || Regex.IsMatch(task,@"[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]"))throw new InvalidDataException();
        var reader=new Thread(delegate(){Console.ReadLine();cancelled=true;});
        reader.IsBackground=true;
        reader.Start();
        token="DSH"+Guid.NewGuid().ToString("N").Substring(0,12);
        var prompt=task+"  Reply on a single line beginning with "+token+": followed by a short answer.";
        if(cancelled || !Foreground())throw new InvalidOperationException();
        edit.SetValue(prompt);
        Thread.Sleep(180);
        try {
            var send=Button(sends);
            if(cancelled || send==null || !Foreground() || edit.Current.Value!=prompt || Button(stops)!=null)throw new InvalidOperationException();
            var invoke=(InvokePattern)send.GetCurrentPattern(InvokePattern.Pattern);
            submitted=true;
            invoke.Invoke();
        } finally {
            if(!submitted && edit.Current.Value==prompt) edit.SetValue("");
        }
        var clock=Stopwatch.StartNew();
        bool working=false;
        while (!cancelled && clock.Elapsed.TotalSeconds<90) {
            Thread.Sleep(350);
            if(cancelled) break;
            var stop=Button(stops);
            if(stop!=null) {
                var identity=stop.GetRuntimeId();
                if(ownedStop!=null && !ownedStop.SequenceEqual(identity)) {
                    submitted=false;
                    Reply(new {state="unconfirmed",stopped=false});
                    return;
                }
                ownedStop=identity;
                working=true;
                continue;
            }
            if(!working || Composer()==null) continue;
            // End ownership at the first idle transition, before reading any later task.
            submitted=false;
            // Allow UI Automation briefly to flush the final WebView2 reply text after Stop disappears.
            for(int settle=0;settle<14 && !cancelled;settle++){
                if(settle>0){
                    Thread.Sleep(150);
                    if(cancelled || Button(stops)!=null) break;
                }
                foreach(var label in Controls(ControlType.Text)){
                    var text=Receipt(label.Current.Name,token);
                    if(text.Length==0 || cancelled)continue;
                    if(target==null) { Reply(new {state="result",id=token,source="windows_uia",text=text});return; }
                    bool saved=Capture(target,name,file);
                    Reply(new {state=saved?"frame_ready":"capture_failed",id=token});
                    return;
                }
            }
            break;
        }
        Reply(new {state=cancelled?"cancelled":"unconfirmed",stopped=Stop()});
    }
    [MTAThread]
    static void Main(string[] args) {
        Console.InputEncoding=new UTF8Encoding(false);
        Console.OutputEncoding=new UTF8Encoding(false);
        SetProcessDPIAware();
        try {
            if(args[0]=="self-test"){
                bool ok = Receipt("DSH123: 测试","DSH123")=="测试"
                    && Receipt("• DSH123：\"完成\"","DSH123")=="完成"
                    && Receipt("DSH123999: decoy","DSH123")==""
                    && Receipt("old DSH123: test","DSH123")=="";
                Reply(new {state=ok?"ok":"error"});
                return;
            }
            using(var mutex=new Mutex(false,@"Local\DSH_Skydive_v1")){
                if(args[0]!="status" && args[0]!="await-focus" && !mutex.WaitOne(0)){Reply(new {state="busy"});return;}
                Run(args[0],args.Length>1?args[1]:"",args.Length>2?args[2]:"");
            }
        } catch {
            bool stopped=false;
            try{ stopped=Stop(); }catch{}
            Reply(new {state=submitted?"unconfirmed":"unavailable",stopped=stopped});
        }
    }
}
