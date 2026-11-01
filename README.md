# RailSafe Local Application

## Quick Start (Windows / VS Code)

1. Extract this zip folder and open the `railsafe` folder in VS Code.
2. Open a terminal and run:
   ```powershell
   python -m venv venv
   .\venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   ```
3. Launch the Streamlit dashboard immediately (even while your Kaggle model is still training!):
   ```powershell
   streamlit run app/dashboard.py
   ```
4. Once your Kaggle training finishes, download `best.pt` and place it at `models/best.pt`.
