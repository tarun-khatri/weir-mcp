# Weir on RapidAPI

`openapi-x.json` describes the public X (Twitter) data endpoints of Weir for RapidAPI's importer,
which reads OpenAPI 3.0. It is made from the canonical file at https://api.weirapp.io/openapi.json;
that one always wins.

Calls made through RapidAPI use your RapidAPI key and your plan there. A call costs 1 credit, plus 1
credit per post and 2 per profile it returns. The answer says what it cost in `X-Credits-Charged`,
and calls that fail are free.
