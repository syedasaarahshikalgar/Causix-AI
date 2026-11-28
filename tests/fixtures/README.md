# Deliberately defective fixtures

`storefront/` is the browser demo: missing hero image and deals page, missing image alt/field label, products console/API/type errors, cart undefined-property crash, and JavaScript lint defects. robots.txt excludes an admin page. Default patch rules independently repair the cart crash, field label and image alt. Fixing the cart crash exposes its subsequent missing API request; regression can correctly show one resolved and one new finding. No backend exists for the sample APIs.

`vite-app/` is a tiny locked Vite frontend: an undefined cart read in src/main.js and an unnamed button. The integration test builds in Docker, maps the bundle exception to original source, verifies the rebuilt cart patch against a reproduced baseline, and checks original source remains unchanged.

These are trusted test inputs. Scan user projects only through the preflight and Docker adapters.
