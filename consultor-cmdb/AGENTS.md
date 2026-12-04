# Consultor CMDB

- Keep this project independent from the Tanium generator.
- Propose and obtain user approval before adding any parsing or transformation of GMUD email bodies. Receiving sample emails is not authorization to implement email features.
- The initial extract-and-compare GMUD tab was approved on 2026-12-03. It must preserve original email text, keep both sources separate and not generate or send messages. Further email behavior still requires approval.
- Test with `node --test consultor-cmdb/lookup.test.cjs consultor-cmdb/gmud.test.cjs` and check desktop/mobile before release.
- Deliver changes to GitHub and `%USERPROFILE%\OneDrive - Claranet\Documentos\Consultor CMDB`, preserving a rollback and verifying file equality.
- Do not commit inventory, email bodies, credentials or private test evidence.
