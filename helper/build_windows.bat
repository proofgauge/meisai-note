@echo off
rem Build meisai-ocr.exe (Meisai Note OCR helper) on Windows.
rem Needs Python 3.11-3.12 (onnxruntime has no wheel for newer Pythons yet) and internet access the first time only.
rem Set MEISAI_PY to the python to use (e.g. python); default is the py launcher's newest: py -3.
rem Output: helper\dist\meisai-ocr\meisai-ocr.exe  (ship the whole folder; models are inside, no network at run time)
setlocal
cd /d "%~dp0"
if defined MEISAI_PY (set "PYX=%MEISAI_PY%") else (set "PYX=py -3")
%PYX% -m venv .build-venv || goto :err
call .build-venv\Scripts\activate.bat
python -m pip install --upgrade pip || goto :err
python -m pip install -r requirements.txt pyinstaller==6.22.3 || goto :err
pyinstaller --noconfirm --onedir --name meisai-ocr --console --collect-data rapidocr --collect-submodules rapidocr --copy-metadata rapidocr --hidden-import pypdfium2 meisai_ocr.py || goto :err
dist\meisai-ocr\meisai-ocr.exe --version || goto :err
echo.
echo OK: dist\meisai-ocr\meisai-ocr.exe
exit /b 0
:err
echo BUILD FAILED. See the messages above.
exit /b 1
