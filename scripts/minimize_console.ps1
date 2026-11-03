param (
    [string]$Title = "ZENA 3D Desktop Avatar",
    [string]$Action = "minimize", # "minimize" or "hide"
    [int]$ParentPid = 0
)

$code = @"
using System;
using System.Runtime.InteropServices;

public class ConsoleWindowHelper {
    [DllImport("user32.dll", EntryPoint = "FindWindow", SetLastError = true)]
    public static extern IntPtr FindWindow(string lpClassName, string lpWindowName);

    [DllImport("user32.dll")]
    public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

    [DllImport("kernel32.dll")]
    public static extern IntPtr GetConsoleWindow();
}
"@

if (-not ([System.Management.Automation.PSTypeName]'ConsoleWindowHelper').Type) {
    Add-Type -TypeDefinition $code -Language CSharp
}

$cmdShow = if ($Action -eq "hide") { 0 } else { 6 } # 6 = SW_MINIMIZE, 0 = SW_HIDE
$minimized = $false

# 1. Parent PID 또는 조상 프로세스 창 핸들 최소화
if ($ParentPid -gt 0) {
    try {
        $currPid = $ParentPid
        for ($i = 0; $i -lt 4; $i++) {
            $p = Get-Process -Id $currPid -ErrorAction SilentlyContinue
            if ($p -and $p.MainWindowHandle -ne [IntPtr]::Zero) {
                [ConsoleWindowHelper]::ShowWindow($p.MainWindowHandle, $cmdShow) | Out-Null
                Write-Output "MINIMIZED_BY_PID: $currPid"
                $minimized = $true
                break
            }
            # WMI로 부모 프로세스 추적
            $parentQuery = Get-CimInstance Win32_Process -Filter "ProcessId = $currPid" -ErrorAction SilentlyContinue
            if ($parentQuery -and $parentQuery.ParentProcessId) {
                $currPid = $parentQuery.ParentProcessId
            } else {
                break
            }
        }
    } catch (_) {}
}

# 2. Window Title로 FindWindow 검색
if (-not $minimized -and $Title) {
    $hWnd = [ConsoleWindowHelper]::FindWindow($null, $Title)
    if ($hWnd -ne [IntPtr]::Zero) {
        [ConsoleWindowHelper]::ShowWindow($hWnd, $cmdShow) | Out-Null
        Write-Output "MINIMIZED_BY_FINDWINDOW: $Title"
        $minimized = $true
    }
}

# 3. MainWindowTitle 매칭 프로세스 검색
if (-not $minimized -and $Title) {
    $targets = Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -like "*$Title*" }
    foreach ($p in $targets) {
        if ($p.MainWindowHandle -ne [IntPtr]::Zero) {
            [ConsoleWindowHelper]::ShowWindow($p.MainWindowHandle, $cmdShow) | Out-Null
            Write-Output "MINIMIZED_BY_PROCESS: $($p.Id)"
            $minimized = $true
            break
        }
    }
}

# 4. Attached Console Window 핸들
if (-not $minimized) {
    $cWnd = [ConsoleWindowHelper]::GetConsoleWindow()
    if ($cWnd -ne [IntPtr]::Zero) {
        [ConsoleWindowHelper]::ShowWindow($cWnd, $cmdShow) | Out-Null
        Write-Output "MINIMIZED_BY_CONSOLE"
        $minimized = $true
    }
}

if (-not $minimized) {
    Write-Output "NOT_FOUND"
}
