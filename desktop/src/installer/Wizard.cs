using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;

sealed class Wizard {
    readonly string root, version;
    readonly long unpacked;
    readonly bool update;
    bool finished, launch;
    public readonly Window Window;
    public bool Busy { get; private set; }
    public string Action { get { return Find<TextBlock>("Label").Text; } }
    public int Percent { get; private set; }

    T Find<T>(string name) where T : FrameworkElement { return (T)Window.FindName(name); }
    static Stream Resource(string name) { return Assembly.GetExecutingAssembly().GetManifestResourceStream(name); }
    static BitmapSource Picture(string name) {
        using (var stream = Resource(name))
            return BitmapFrame.Create(stream, BitmapCreateOptions.None, BitmapCacheOption.OnLoad);
    }

    public Wizard(string root, string version, string previous, string folder, long unpacked) {
        this.root = root;
        this.version = version;
        this.unpacked = unpacked;
        update = previous.Length > 0;
        using (var xaml = Resource("Wizard.xaml")) Window = (Window)XamlReader.Load(xaml);
        Window.FontFamily = new FontFamily(new Uri(AppDomain.CurrentDomain.BaseDirectory), "./#IBM Plex Sans");
        double scale = Math.Min(1, Math.Min(SystemParameters.WorkArea.Height / Window.Height,
                                           SystemParameters.WorkArea.Width / Window.Width));
        Window.Width *= scale;
        Window.Height *= scale;
        Window.Icon = Find<Image>("Owl").Source = Picture("owl.png");
        Find<TextBlock>("Heading").Text = previous == version ? "Переустановить?" :
            update ? "Обновить SofaTV?" : "Установить SofaTV?";
        Find<TextBlock>("Previous").Text = update ? previous + "  →  " : "";
        Find<TextBlock>("Version").Text = version;
        Find<TextBlock>("Description").Text = update
            ? "Заменим старую версию. Адрес сервера, профиль и разрешения останутся на месте."
            : "Установим приложение для вашего пользователя и добавим ярлык на рабочий стол.";
        Find<TextBlock>("Folder").Text = folder;
        Find<TextBlock>("Folder").ToolTip = folder;
        Find<TextBlock>("Label").Text = previous == version ? "Переустановить" : update ? "Обновить" : "Установить";
        Find<Button>("Primary").Click += (s, e) => Confirm(!finished && AppRunning());
        Find<Button>("Cancel").Click += (s, e) => Window.Close();
        Find<Button>("Exit").Click += (s, e) => Window.Close();
        Find<Grid>("Sky").MouseLeftButtonDown += (s, e) => Window.DragMove();
        Window.KeyDown += (s, e) => { if (e.Key == Key.Escape) Window.Close(); };
        Window.Closing += (s, e) => e.Cancel = Busy;
    }

    static bool AppRunning() {
        using (var current = Process.GetCurrentProcess()) {
            foreach (var app in Process.GetProcessesByName("SofaTV").Concat(Process.GetProcessesByName("sofaTV Desktop"))) {
                using (app) {
                    try {
                        if (app.SessionId == current.SessionId) return true;
                    } catch (InvalidOperationException) { /* Already closed. */ }
                }
            }
        }
        return false;
    }

    public void Confirm(bool appRunning) {
        if (Busy) return;
        if (finished) {
            launch = true;
            Window.Close();
            return;
        }
        if (appRunning) {
            Find<TextBlock>("Description").Text = "Закройте SofaTV через «Выйти» в трее или крестиком в старой версии. Повторите попытку.";
            return;
        }
        Busy = true;
        foreach (var name in new[] { "Primary", "Cancel", "Exit", "Previous" })
            Find<FrameworkElement>(name).Visibility = Visibility.Hidden;
        Find<TextBlock>("Heading").Text = update ? "Обновляем SofaTV" : "Устанавливаем SofaTV";
        Find<Border>("Meter").Visibility = Visibility.Visible;
        Refresh();
        File.WriteAllText(Path.Combine(root, "confirmed"), "");
    }

    public void Refresh() {
        if (!Busy) return;
        if (File.Exists(Path.Combine(root, "finished"))) {
            Busy = false;
            finished = true;
            Find<TextBlock>("Heading").Text = "Всё готово!";
            Find<TextBlock>("Description").Text = update ? "SofaTV обновлена. Ваш профиль и настройки сохранены."
                : "SofaTV установлена. Для входа понадобится адрес сервера.";
            Find<TextBlock>("Label").Text = "Запустить SofaTV";
            Find<TextBlock>("Version").Text = version;
            Find<Border>("Meter").Visibility = Visibility.Hidden;
            Find<Button>("Primary").Margin = new Thickness(0);
            Find<Button>("Primary").Visibility = Find<Button>("Exit").Visibility = Visibility.Visible;
            return;
        }
        var stage = new DirectoryInfo(Path.Combine(root, "7z-out"));
        string status = update ? "Готовим замену версии…" : "Готовим папку приложения…";
        if (File.Exists(Path.Combine(root, "copied"))) {
            Percent = 100;
            status = "Создаём ярлыки…";
        } else if (stage.Exists) {
            try {
                var bytes = stage.EnumerateFiles("*", SearchOption.AllDirectories).Sum(f => f.Length);
                Percent = Math.Max(Percent, (int)Math.Min(100, bytes * 100 / unpacked));
            } catch (IOException) { /* NSIS may still be writing a file. */ }
            status = Percent == 100 ? "Копируем файлы…" : "Распаковываем файлы…";
        }
        Find<TextBlock>("Description").Text = status;
        Find<TextBlock>("Version").Text = Percent + "%";
        Find<Border>("Bar").Width = 4.64 * Percent;
    }

    int Run(Process parent) {
        var sheet = Picture("lake.png");
        var lake = Find<Image>("Lake");
        var timer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(83) };
        int frame = 0;
        timer.Tick += (s, e) => {
            if (parent.HasExited) {
                bool interrupted = Busy;
                Busy = false;
                Window.Close();
                if (interrupted) MessageBox.Show("Установка прервалась. Запустите установщик снова.", "SofaTV");
                return;
            }
            if (frame % 3 == 0) Refresh();
            if (SystemParameters.ClientAreaAnimation || lake.Source == null)
                lake.Source = new CroppedBitmap(sheet, new Int32Rect(frame % 8 * 264, frame / 8 * 116, 264, 116));
            frame = (frame + 1) % 72;
        };
        timer.Start();
        Window.ShowDialog();
        timer.Stop();
        return launch ? 10 : 0;
    }

    [STAThread]
    static int Main(string[] args) {
        try {
            using (var parent = Process.GetProcessById(int.Parse(args[0]))) {
                var wizard = new Wizard(AppDomain.CurrentDomain.BaseDirectory, args[1], args[2], args[3],
                                        long.Parse(args[4]) * 1024);
                return wizard.Run(parent);
            }
        } catch (Exception error) {
            MessageBox.Show(error.Message, "SofaTV", MessageBoxButton.OK, MessageBoxImage.Error);
            return 2;
        }
    }
}
