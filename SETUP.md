# Project setup checklist

## Installing this setup into another project

To copy this venv setup into a new or existing project folder, open PowerShell in the target project folder and run:

```powershell
C:\Users\BRLW\Git\project_bootstrap\install-python-venv-setup.ps1
```

The installer copies or updates these files in the target project:

```text
tools/ensure-venv.ps1
.vscode/tasks.json
SETUP.md
```

After installing the setup into a project, you can run the venv check manually with:

```powershell
.\tools\ensure-venv.ps1
```

When the project is opened in VS Code, the folder-open task in `.vscode/tasks.json` can run the venv check automatically.

## Project setup checklist

When opening this project:

1. Check whether `.venv` exists.
2. If `.venv` does not exist:
   - create it with `python -m venv .venv`
   - upgrade pip
   - install `requirements.txt` if present
3. If `.venv` already exists:
   - do not reinstall requirements automatically
   - optionally run `python -m pip check`
4. Use `.venv` as the project interpreter.

## Automated setup

This project includes a PowerShell setup script:

```powershell
.\tools\ensure-venv.ps1
```

The script creates `.venv` if it does not already exist. It only installs `requirements.txt` when a new virtual environment is created.

If `.venv` already exists, the script skips dependency installation and runs `pip check` to identify broken installed dependencies.

## VS Code folder-open task

This project also includes a VS Code task in `.vscode/tasks.json` that runs the setup script automatically when the folder is opened.

The first time VS Code detects this automatic task, it may ask whether automatic tasks are allowed for this workspace. Choose to allow the task if you want the venv check to run automatically.
