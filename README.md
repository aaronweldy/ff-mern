# Orca Fantasy Football

Personal project to create a season-long, total-score-based fantasy football platform. Gained experience in React, Redux, Node.js, Express, Firebase, MongoDB, authentication with JWT, and more over the course of the project.

## Features

- **Season-long, customizable leagues**: run a league with almost any combination of scoring settings & teams.  
- **Flexible scoring system**: Run your league your way, with fully customizable scoring settings for supported stats.  
- **Commissioner support**: Edit any aspect of your league after it's been created, from the number of teams to setting the scores each week.
- **User customization**: Personalize your team and league with uploadable logos
- **Detailed scoring breakdown**: See how each team performed each week, with a breakdown table of exactly where their points came from

## Run the website
- **Client**:
  - Create a **.env** file with the values `REACT_APP_PUBLIC_URL`, `REACT_APP_BACKEND_URL`, `REACT_APP_DEFAULT_LOGO` provided
  - pnpm --filter ff-mern start
- **Server**
  - Set up a firebase project & create a firebase config file
  - **firebase serve**

## API latency on Render

After deployment, search the service's **Logs** for `http_request` to find the server duration and status for each request. Routes use Express templates, such as `/api/v1/league/:id`. Requests completed by middleware before route matching, including CORS preflights, appear under `/api/v1/*` with their HTTP method.

To summarize the latest log sample by endpoint, run this from the repo root with the Render service ID:

```sh
render logs --resources srv-YOUR-SERVICE-ID --type app --text http_request --limit 1000 --output text \
  | node backend/scripts/summarize-latency.mjs
```

The report shows completed request counts, p50, p95, and how many took at least 1.5 seconds within the log sample. It also shows timings for the Firestore reads in league teams and player scores, and for Firestore and any blocking NFLverse load in defense stats. Browser DevTools shows these timings in the `Server-Timing` response header.

The teams timings report the Firestore query separately from snapshot decoding. Team document count and uncompressed response JSON size help interpret slow reads. The JSON size describes the body the server generated, including for requests that return HTTP 304.
