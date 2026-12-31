# oh no, it's 2027!

Mobile-first asynchronous trivia for NYE. Start: `python server.py`. Install requirements from requirements.txt. Configure QUESTION_BANK (JSON array with 21 questions), HOST_PASSWORD and DATABASE_URL for production. Keep the bank and credentials outside GitHub. SQLite is only for local development. Public entry at /, host at /host, results at /results. The host ends the game permanently; submitted entries cannot be edited.
