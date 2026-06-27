#!/bin/bash
# Start Express API server on port 3001
node --import tsx/esm server/index.ts &
SERVER_PID=$!

# Start Vite dev server on port 5000 (proxies /api to 3001)
npx vite --port 5000 --host &
VITE_PID=$!

# Wait for both
wait $SERVER_PID $VITE_PID
