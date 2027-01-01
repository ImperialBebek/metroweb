# Windows PowerShell 5.1. Controls only the named local Hyper-V guest.
[CmdletBinding()]
param(
    [ValidateSet('Snapshot', 'Tap', 'Back', 'Start', 'SwipeLeft', 'SwipeRight')]
    [string]$Action = 'Snapshot',
    [ValidateRange(0,479)][int]$X,
    [ValidateRange(0,799)][int]$Y,
    [ValidateRange(0,5000)][int]$RecordMs = 0,
    [string]$VMName = 'WP81 WVGA'
)
$ErrorActionPreference = 'Stop'
if ($Action -eq 'Tap' -and !($PSBoundParameters.ContainsKey('X') -and $PSBoundParameters.ContainsKey('Y'))) {
    throw 'Tap needs both -X and -Y in 480 by 800 guest pixels.'
}
Add-Type -AssemblyName System.Drawing
$ns = 'root/virtualization/v2'
$vm = @(Get-CimInstance -Namespace $ns -ClassName Msvm_ComputerSystem |
    Where-Object { $_.ElementName -eq $VMName -and $_.Name -ne $env:COMPUTERNAME })
if ($vm.Count -ne 1 -or $vm[0].EnabledState -ne 2) { throw "Expected one running VM named $VMName" }

function Get-GuestDevice($class) {
    $devices = @(Get-CimAssociatedInstance -InputObject $vm[0] -ResultClassName $class |
        Where-Object { $class -ne 'Msvm_VirtualSystemSettingData' -or $_.VirtualSystemType -eq 'Microsoft:Hyper-V:System:Realized' })
    if ($devices.Count -ne 1) { throw "Expected one $class on $VMName" }
    $devices[0]
}
function Invoke-GuestDevice($device, $method, $params) {
    $result = Invoke-CimMethod -InputObject $device -MethodName $method -Arguments $params
    if ($result.ReturnValue -ne 0) { throw "$method failed with code $($result.ReturnValue)" }
    $result
}
$svc = Get-CimInstance -Namespace $ns -ClassName Msvm_VirtualSystemManagementService
$target = Get-GuestDevice Msvm_VirtualSystemSettingData
$folder = Join-Path $PSScriptRoot ('../../private/wp81-automation/{0}-{1}' -f (Get-Date -Format yyyyMMdd-HHmmss-fff), $Action)
$out = (New-Item -ItemType Directory -Path $folder -Force).FullName

function Read-GuestFrame([int]$width, [int]$height) {
    $result = Invoke-GuestDevice $svc GetVirtualSystemThumbnailImage @{
        TargetSystem = $target
        WidthPixels = [uint16]$width
        HeightPixels = [uint16]$height
    }
    if ($result.ImageData.Length -ne 4 + 2 * $width * $height) { throw 'Unexpected Hyper-V RGB565 frame size' }
    return ,$result.ImageData
}
function Save-GuestFrame($bytes, $width, $height, $name) {
    $bitmap = [Drawing.Bitmap]::new($width, $height, [Drawing.Imaging.PixelFormat]::Format16bppRgb565)
    try {
        $rect = [Drawing.Rectangle]::new(0, 0, $width, $height)
        $bits = $bitmap.LockBits($rect, 'WriteOnly', $bitmap.PixelFormat)
        try {
            # This provider prefixes the packed RGB565 scanlines with four bytes.
            [Runtime.InteropServices.Marshal]::Copy($bytes, 4, $bits.Scan0, $bytes.Length - 4)
        } finally { $bitmap.UnlockBits($bits) }
        $bitmap.Save((Join-Path $out $name), [Drawing.Imaging.ImageFormat]::Png)
    } finally { $bitmap.Dispose() }
}

Save-GuestFrame (Read-GuestFrame 480 800) 480 800 'before.png'
$swipe = $Action -in 'SwipeLeft','SwipeRight'
if ($swipe) {
    $X = if ($Action -eq 'SwipeLeft') { 410 } else { 70 }
    $Y = 480
}
if ($Action -eq 'Tap' -or $swipe) {
    $mouse = Get-GuestDevice Msvm_SyntheticMouse
    $null = Invoke-GuestDevice $mouse SetAbsolutePosition @{HorizontalPosition=$X; VerticalPosition=$Y}
    Start-Sleep -Milliseconds 70
} elseif ($Action -in 'Back','Start') {
    $keyboard = Get-GuestDevice Msvm_Keyboard
    # The WP81 guest maps Escape to Back and F2 to Start.
    $key = if ($Action -eq 'Back') { 27 } else { 113 }
}
$frames = [Collections.Generic.List[object]]::new()
function Add-GuestSample {
    $begin = $clock.ElapsedMilliseconds
    $bytes = Read-GuestFrame 240 400
    $frames.Add([pscustomobject]@{
        BeginMs=$begin; EndMs=$clock.ElapsedMilliseconds
        File=('{0:D4}.png' -f $frames.Count); Bytes=$bytes
    })
}
$clock = [Diagnostics.Stopwatch]::StartNew()
if ($swipe) {
    try {
        $null = Invoke-GuestDevice $mouse SetButtonState @{ButtonIndex=[uint32]1; IsDown=$true}
        foreach ($i in 1..12) {
            $position = [int]($X + (480 - 2 * $X) * $i / 12)
            $null = Invoke-GuestDevice $mouse SetAbsolutePosition @{HorizontalPosition=$position; VerticalPosition=$Y}
            if ($clock.ElapsedMilliseconds -lt $RecordMs) { Add-GuestSample }
            else { Start-Sleep -Milliseconds 16 }
        }
    } finally {
        $null = Invoke-GuestDevice $mouse SetButtonState @{ButtonIndex=[uint32]1; IsDown=$false}
    }
}
if ($Action -eq 'Tap') {
    $null = Invoke-GuestDevice $mouse ClickButton @{ButtonIndex=[uint32]1}
} elseif ($Action -in 'Back','Start') {
    $null = Invoke-GuestDevice $keyboard TypeKey @{KeyCode=[uint32]$key}
}
$inputMs = $clock.ElapsedMilliseconds
# Store in memory during motion. Timestamp both sides of each provider call.
while ($clock.ElapsedMilliseconds -lt $RecordMs -and $frames.Count -lt 500) {
    Add-GuestSample
}
if ($Action -ne 'Snapshot' -and $clock.ElapsedMilliseconds -lt 1250) {
    Start-Sleep -Milliseconds (1250 - $clock.ElapsedMilliseconds)
}
Save-GuestFrame (Read-GuestFrame 480 800) 480 800 'after.png'
[pscustomobject]@{
    VM=$VMName; Action=$Action; X=$X; Y=$Y; InputCompletedMs=$inputMs
    RecordMs=$RecordMs; Samples=$frames.Count
} | ConvertTo-Json | Set-Content (Join-Path $out 'run.json') -Encoding UTF8
if ($frames.Count) {
    $frames | Select-Object BeginMs,EndMs,File | Export-Csv (Join-Path $out 'frames.csv') -NoTypeInformation
    foreach ($frame in $frames) { Save-GuestFrame $frame.Bytes 240 400 $frame.File }
}
$out
