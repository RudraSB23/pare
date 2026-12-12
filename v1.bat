@echo off
setlocal EnableDelayedExpansion

title AI Launcher
color 07
cd /d "%~dp0"

for /F "delims=#" %%A in ('prompt #$E# ^& for %%B in ^(1^) do rem') do set "ESC=%%A"

set "C_RESET=!ESC![0m"
set "C_TITLE=!ESC![97m"
set "C_STEP=!ESC![96m"
set "C_LABEL=!ESC![92m"
set "C_VALUE=!ESC![37m"
set "C_TEXT=!ESC![37m"
set "C_DIM=!ESC![90m"
set "C_WARN=!ESC![93m"
set "C_ERROR=!ESC![91m"
set "C_VISION=!ESC![95m"
set "C_TEXTMODE=!ESC![94m"

set "MODEL_DIR=%~dp0MODELS"
set "VISION_DIR=%~dp0MODELS\VISION"
set "CPU_DIR=%~dp0llama-cpu"
set "CUDA_DIR=%~dp0llama-cuda"
set "ENGINE_DIR="
set "ENGINE_NAME="
set "PORT=8080"

:menu
cls
echo !C_STEP![1/4] Detecting best engine...!C_RESET!
echo.

set "HAS_NVIDIA="
set "ENGINE_DIR="
set "ENGINE_NAME="

where nvidia-smi >nul 2>nul
if not errorlevel 1 (
    nvidia-smi -L >nul 2>nul
    if not errorlevel 1 (
        set "HAS_NVIDIA=1"
    )
)

if defined HAS_NVIDIA (
    if exist "%CUDA_DIR%\llama-server.exe" (
        set "ENGINE_DIR=%CUDA_DIR%"
        set "ENGINE_NAME=CUDA / NVIDIA GPU"
    )
)

if not defined ENGINE_DIR (
    if exist "%CPU_DIR%\llama-server.exe" (
        set "ENGINE_DIR=%CPU_DIR%"
        set "ENGINE_NAME=CPU"
    ) else (
        echo !C_ERROR!ERROR:!C_RESET! !C_TEXT!No working engine found.!C_RESET!
        echo !C_WARN!Check llama-cpu and llama-cuda folders.!C_RESET!
        echo.
        pause
        exit /b
    )
)

echo !C_LABEL!Engine selected :!C_RESET! !C_VALUE!!ENGINE_NAME!!C_RESET!
echo !C_LABEL!Models folder   :!C_RESET! !C_VALUE!!MODEL_DIR!!C_RESET!
echo !C_LABEL!Vision folder   :!C_RESET! !C_VALUE!!VISION_DIR!!C_RESET!
echo !C_LABEL!Port            :!C_RESET! !C_VALUE!!PORT!!C_RESET!
echo.

echo !C_STEP![2/4] Available models!C_RESET!
echo !C_DIM!------------------------------------------------------------!C_RESET!

set /a count=0
for %%F in ("%MODEL_DIR%\*.gguf") do (
    set "name=%%~nxF"
    echo !name! | find /i "mtp" >nul
    if errorlevel 1 (
        set /a count+=1
        set "model[!count!]=%%~nxF"
        set "mmname=%%~nF.gguf"
        if exist "%VISION_DIR%\!mmname!" (
            echo  !C_VALUE!!count!. !C_TEXT!!name!!C_RESET!   !C_VISION![VISION]!C_RESET!
        ) else (
            echo  !C_VALUE!!count!. !C_TEXT!!name!!C_RESET!   !C_TEXTMODE![TEXT]!C_RESET!
        )
    )
)

if !count!==0 (
    echo !C_WARN!No runnable GGUF models found in MODELS folder.!C_RESET!
    echo.
    pause
    exit /b
)

echo !C_DIM!------------------------------------------------------------!C_RESET!
echo.
echo !C_STEP![3/4] Enter model number, or type Q to quit!C_RESET!
set "pick="
set /p "pick=!C_LABEL!Selection^>!C_RESET! "

if /i "!pick!"=="Q" exit /b
if not defined model[%pick%] (
    echo.
    echo !C_ERROR!Invalid selection.!C_RESET!
    timeout /t 2 >nul
    goto menu
)

set "MODEL_NAME=!model[%pick%]!"
set "MODEL_PATH=%MODEL_DIR%\!MODEL_NAME!"
for %%A in ("!MODEL_NAME!") do set "MODEL_BASE=%%~nA"
set "MMPROJ_PATH=%VISION_DIR%\!MODEL_BASE!.gguf"

cls
echo !C_DIM!============================================================!C_RESET!
echo !C_TITLE!                       LAUNCH SUMMARY!C_RESET!
echo !C_DIM!============================================================!C_RESET!
echo.
echo !C_LABEL!Model  :!C_RESET! !C_VALUE!!MODEL_NAME!!C_RESET!
echo !C_LABEL!Engine :!C_RESET! !C_VALUE!!ENGINE_NAME!!C_RESET!
echo !C_LABEL!Port   :!C_RESET! !C_VALUE!!PORT!!C_RESET!

if exist "!MMPROJ_PATH!" (
    echo !C_LABEL!Mode   :!C_RESET! !C_VISION!Vision!C_RESET!
    echo !C_LABEL!mmproj :!C_RESET! !C_VALUE!!MODEL_BASE!.gguf!C_RESET!
) else (
    echo !C_LABEL!Mode   :!C_RESET! !C_TEXTMODE!Text!C_RESET!
    echo !C_LABEL!mmproj :!C_RESET! !C_DIM!None!C_RESET!
)

echo.
echo !C_STEP![4/4] Starting server...!C_RESET!
echo !C_DIM!============================================================!C_RESET!
echo.

cd /d "!ENGINE_DIR!"

if exist "!MMPROJ_PATH!" (
    .\llama-server.exe -m "!MODEL_PATH!" --mmproj "!MMPROJ_PATH!" -ngl 999 --host 127.0.0.1 --port !PORT! --webui-mcp-proxy
) else (
    .\llama-server.exe -m "!MODEL_PATH!" -ngl 999 --host 127.0.0.1 --port !PORT! --webui-mcp-proxy
)

echo.
pause
exit /b