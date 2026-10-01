param (
    [string]$Action = "play_pause"
)

$code = @"
using System;
using System.Runtime.InteropServices;

public class MediaController {
    [DllImport("user32.dll")]
    public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);

    private const int KEYEVENTF_EXTENDEDKEY = 0x1;
    private const int KEYEVENTF_KEYUP = 0x2;

    public static void SendKey(byte vk) {
        keybd_event(vk, 0, KEYEVENTF_EXTENDEDKEY, UIntPtr.Zero);
        System.Threading.Thread.Sleep(35);
        keybd_event(vk, 0, KEYEVENTF_EXTENDEDKEY | KEYEVENTF_KEYUP, UIntPtr.Zero);
    }
}

"@

if (-not ([System.Management.Automation.PSTypeName]'MediaController').Type) {
    Add-Type -TypeDefinition $code -Language CSharp
}

# VK Codes
# 0xB0 = 176 (VK_MEDIA_NEXT_TRACK)
# 0xB1 = 177 (VK_MEDIA_PREV_TRACK)
# 0xB2 = 178 (VK_MEDIA_STOP)
# 0xB3 = 179 (VK_MEDIA_PLAY_PAUSE)
# 0xAF = 175 (VK_VOLUME_UP)
# 0xAE = 174 (VK_VOLUME_DOWN)
# 0xAD = 173 (VK_VOLUME_MUTE)

switch ($Action.ToLower()) {
    "next" { [MediaController]::SendKey(0xB0); Write-Output "NEXT_OK" }
    "prev" { [MediaController]::SendKey(0xB1); Write-Output "PREV_OK" }
    "previous" { [MediaController]::SendKey(0xB1); Write-Output "PREV_OK" }
    "stop" { [MediaController]::SendKey(0xB2); Write-Output "STOP_OK" }
    "play" { [MediaController]::SendKey(0xB3); Write-Output "PLAY_PAUSE_OK" }
    "pause" { [MediaController]::SendKey(0xB3); Write-Output "PLAY_PAUSE_OK" }
    "play_pause" { [MediaController]::SendKey(0xB3); Write-Output "PLAY_PAUSE_OK" }
    "toggle" { [MediaController]::SendKey(0xB3); Write-Output "PLAY_PAUSE_OK" }
    "vol_up" { [MediaController]::SendKey(0xAF); [MediaController]::SendKey(0xAF); Write-Output "VOL_UP_OK" }
    "vol_down" { [MediaController]::SendKey(0xAE); [MediaController]::SendKey(0xAE); Write-Output "VOL_DOWN_OK" }
    "volume_up" { [MediaController]::SendKey(0xAF); [MediaController]::SendKey(0xAF); Write-Output "VOL_UP_OK" }
    "volume_down" { [MediaController]::SendKey(0xAE); [MediaController]::SendKey(0xAE); Write-Output "VOL_DOWN_OK" }
    "mute" { [MediaController]::SendKey(0xAD); Write-Output "MUTE_OK" }
    default { Write-Output "UNKNOWN_ACTION: $Action" }
}
