# scripts/monitor_off.ps1
# Windows 디스플레이(모니터) 화면 절전/끄기 스크립트
# 시스템을 Sleep(절전모드) 시키지 않고, 순수 디스플레이 화면 전원만 차단합니다.
# 마우스 이동이나 키보드 입력 시 화면이 즉각 복귀됩니다.

$code = @"
using System;
using System.Runtime.InteropServices;

public class DisplayController {
    [DllImport("user32.dll")]
    public static extern IntPtr SendMessage(IntPtr hWnd, int Msg, IntPtr wParam, IntPtr lParam);

    private const int WM_SYSCOMMAND = 0x0112;
    private const int SC_MONITORPOWER = 0xF170;
    private static readonly IntPtr HWND_BROADCAST = new IntPtr(0xffff);

    public static void TurnOff() {
        // lParam: 2 = monitor power off, 1 = low power, -1 = monitor on
        SendMessage(HWND_BROADCAST, WM_SYSCOMMAND, new IntPtr(SC_MONITORPOWER), new IntPtr(2));
    }
}
"@

if (-not ([System.Management.Automation.PSTypeName]'DisplayController').Type) {
    Add-Type -TypeDefinition $code -Language CSharp
}

# 키보드(Enter)나 마우스 클릭 잔여 입력으로 즉각 화면이 재점등되는 것을 방지하기 위해 400ms 지연
Start-Sleep -Milliseconds 400
[DisplayController]::TurnOff()
Write-Output "MONITOR_OFF_OK"
