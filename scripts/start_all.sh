#!/bin/bash
# =============================================================================
# ProcureMind AI — Start All Services
# Starts backend and frontend in parallel with clean output.
# Run from the project root directory.
# =============================================================================

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'
BLUE='\033[0;34m'; BOLD='\033[1m'; NC='\033[0m'

echo ""
echo -e "${BOLD}================================================${NC}"
echo -e "${BOLD}  ProcureMind AI — Starting All Services${NC}"
echo -e "${BOLD}================================================${NC}"

# Check we're in project root
if [ ! -f "./backend/package.json" ]; then
  echo -e "${RED}ERROR: Run this from the project root directory${NC}"
  echo "  cd /path/to/procuremind && bash scripts/start_all.sh"
  exit 1
fi

# Kill any existing processes on our ports
echo -e "\n${BLUE}Clearing ports 5000 and 3000…${NC}"
lsof -ti:5000 | xargs kill -9 2>/dev/null && echo "  Killed process on :5000" || true
lsof -ti:3000 | xargs kill -9 2>/dev/null && echo "  Killed process on :3000" || true
sleep 1

# Create log directory
mkdir -p ./logs

# Start backend
echo -e "\n${BLUE}Starting backend (Node.js/Express on :5000)…${NC}"
cd backend
npm run dev > ../logs/backend.log 2>&1 &
BACKEND_PID=$!
cd ..
echo "  PID: $BACKEND_PID  |  Logs: ./logs/backend.log"

# Wait for backend to be ready (max 15 seconds)
echo -n "  Waiting for backend"
for i in $(seq 1 15); do
  sleep 1
  if curl -s http://localhost:5000/health > /dev/null 2>&1; then
    echo -e " ${GREEN}✓${NC}"
    break
  fi
  echo -n "."
  if [ $i -eq 15 ]; then
    echo -e " ${RED}timeout${NC}"
    echo -e "  ${YELLOW}Check ./logs/backend.log for errors${NC}"
  fi
done

# Start frontend
echo -e "\n${BLUE}Starting frontend (React on :3000)…${NC}"
cd frontend
BROWSER=none npm start > ../logs/frontend.log 2>&1 &
FRONTEND_PID=$!
cd ..
echo "  PID: $FRONTEND_PID  |  Logs: ./logs/frontend.log"

# Wait for frontend (max 30 seconds)
echo -n "  Waiting for frontend"
for i in $(seq 1 30); do
  sleep 1
  if curl -s http://localhost:3000 > /dev/null 2>&1; then
    echo -e " ${GREEN}✓${NC}"
    break
  fi
  echo -n "."
done

# Save PIDs for stop script
echo "$BACKEND_PID" > ./logs/backend.pid
echo "$FRONTEND_PID" > ./logs/frontend.pid

echo ""
echo -e "${BOLD}================================================${NC}"
echo -e "${GREEN}${BOLD}  ✅ ProcureMind AI is running!${NC}"
echo -e "${BOLD}================================================${NC}"
echo ""
echo -e "  ${BOLD}Frontend:${NC}  http://localhost:3000"
echo -e "  ${BOLD}Backend:${NC}   http://localhost:5000"
echo -e "  ${BOLD}Login:${NC}     analyst@procuremind.ai"
echo -e "  ${BOLD}Password:${NC}  ProcureMind2024!"
echo ""
echo -e "  Logs:  ./logs/backend.log  |  ./logs/frontend.log"
echo -e "  Stop:  bash scripts/stop_all.sh"
echo ""
echo -e "  ${YELLOW}Press Ctrl+C to stop both services${NC}"
echo ""

# Keep script alive and handle Ctrl+C gracefully
trap "echo ''; echo 'Stopping services…'; kill $BACKEND_PID $FRONTEND_PID 2>/dev/null; exit 0" INT TERM
wait
