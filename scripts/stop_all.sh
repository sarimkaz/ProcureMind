#!/bin/bash
# Stop all ProcureMind AI services
RED='\033[0;31m'; GREEN='\033[0;32m'; BOLD='\033[1m'; NC='\033[0m'

echo -e "\n${BOLD}Stopping ProcureMind AI services…${NC}"

# Kill by saved PIDs
if [ -f ./logs/backend.pid ]; then
  kill $(cat ./logs/backend.pid) 2>/dev/null && echo -e "  ${GREEN}✓${NC} Backend stopped" || true
  rm ./logs/backend.pid
fi
if [ -f ./logs/frontend.pid ]; then
  kill $(cat ./logs/frontend.pid) 2>/dev/null && echo -e "  ${GREEN}✓${NC} Frontend stopped" || true
  rm ./logs/frontend.pid
fi

# Force-kill anything still on the ports
lsof -ti:5000 | xargs kill -9 2>/dev/null || true
lsof -ti:3000 | xargs kill -9 2>/dev/null || true
lsof -ti:3001 | xargs kill -9 2>/dev/null || true

echo -e "  ${GREEN}✓${NC} Ports 3000, 3001, 5000 cleared"
echo -e "\n${BOLD}All services stopped.${NC}\n"
