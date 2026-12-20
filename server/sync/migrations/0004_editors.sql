-- Accounts the admin panel lets edit course content from the app (for now: a flashcard's
-- question, published at once). Off for every code until turned on in the panel.
ALTER TABLE account ADD COLUMN editor INTEGER NOT NULL DEFAULT 0;
