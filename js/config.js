// config.js — where the CRM's data lives. No secrets here: this file is public.
// The real data repository (build step 5). The scratch repository with invented data is retired:
// a key stored while the app pointed there opens the real repository instead.
export const DATA_REPO = 'Tahershehabi99/akap-crm-data';
export const RETIRED_REPOS = ['Tahershehabi99/akap-crm-scratch'];
/** The repository to open for a stored key: the one it was stored with, unless that one is retired. */
export const repoFor = (stored) => (!stored || RETIRED_REPOS.includes(stored) ? DATA_REPO : stored);
export const DATA_BRANCH = 'main';
/** "Update from email now" on Today. Off until its token is saved on GitHub (ADR-020): without it a press starts nothing. */
export const UPDATE_BUTTON = false;
