# Offline authoring only. No recording, playback, downloads or network access.
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Speech
$lessons = Get-Content -LiteralPath "$PSScriptRoot\..\frontend\src\planner\tutorials.json" -Raw -Encoding UTF8 | ConvertFrom-Json
$folder = Join-Path $PSScriptRoot "academy"
if (!(Test-Path -LiteralPath $folder)) { New-Item -Path $folder -ItemType Directory | Out-Null }
foreach ($id in "heel","press","roll") {
    $path = Join-Path $folder "$id.wav"
    if (Test-Path -LiteralPath $path) { throw "Existing asset. Verify before regenerating." }
    $speaker = [System.Speech.Synthesis.SpeechSynthesizer]::new()
    try {
        $speaker.SelectVoice("Microsoft Zira Desktop")
        $speaker.SetOutputToWaveFile($path)
        $speaker.Speak($lessons.$id.script)
    } finally { $speaker.Dispose() }
    Get-FileHash -LiteralPath $path | Format-List Hash,Path
}
