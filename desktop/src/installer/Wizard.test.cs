using System;
using System.IO;
using System.Windows;

class WizardTests {
    static void Check(bool ok, string detail) {
        if (!ok) throw new Exception(detail);
    }

    [STAThread]
    static void Main() {
        var root = Directory.CreateDirectory(Path.Combine(Path.GetTempPath(), Guid.NewGuid().ToString())).FullName;
        var setup = new Wizard(root, "0.9.2", "", @"C:\Programs\SofaTV", 1024);
        Check(setup.Action == "Установить", "Первый запуск");
        setup.Window.Close();
        Check(!File.Exists(Path.Combine(root, "confirmed")), "Отмена не запускает установку");

        var same = new Wizard(root, "0.9.2", "0.9.2", @"C:\Programs\SofaTV", 1024);
        Check(same.Action == "Переустановить", "Повторная установка");
        same.Window.Close();

        var update = new Wizard(root, "0.9.2", "0.9.1", @"C:\Programs\SofaTV", 1024);
        Check(update.Action == "Обновить", "Доступно обновление");
        update.Confirm(true);
        Check(!update.Busy && !File.Exists(Path.Combine(root, "confirmed")), "Открытое приложение блокирует замену");
        update.Confirm(false);
        Check(File.Exists(Path.Combine(root, "confirmed")), "Подтверждение");
        Check(update.Busy, "Нельзя закрыть при замене файлов");
        var stage = Directory.CreateDirectory(Path.Combine(root, "7z-out")).FullName;
        File.WriteAllBytes(Path.Combine(stage, "sample"), new byte[512]);
        update.Refresh();
        Check(update.Percent == 50 && update.Busy, "Прогресс распаковки");
        File.WriteAllText(Path.Combine(root, "copied"), "");
        update.Refresh();
        Check(update.Busy, "После копирования ждём регистрации приложения");
        File.WriteAllText(Path.Combine(root, "finished"), "");
        update.Refresh();
        Check(!update.Busy && update.Action == "Запустить SofaTV", "Финальный экран");
        update.Window.Close();
        File.Delete(Path.Combine(stage, "sample"));
        Directory.Delete(stage);
        foreach (var name in new[] { "confirmed", "copied", "finished" }) File.Delete(Path.Combine(root, name));
        Directory.Delete(root);
        Console.WriteLine("Installer wizard tests passed");
    }
}
