#!/bin/bash
# Bash script to ingest a GitHub repository
# Usage: ./ingest-repo.sh OWNER REPO_NAME GITHUB_TOKEN

if [ $# -lt 3 ]; then
    echo "Usage: $0 <owner> <repo-name> <github-token>"
    echo "Example: $0 vercel next.js YOUR_GITHUB_TOKEN"
    exit 1
fi

OWNER=$1
REPO=$2
TOKEN=$3
API_URL="http://localhost:3002"

echo "🚀 Ingesting repository: $OWNER/$REPO"
echo ""

response=$(curl -s -X POST "$API_URL/api/ingest" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d "{
    \"owner\": \"$OWNER\",
    \"name\": \"$REPO\",
    \"incremental\": true
  }")

if [ $? -eq 0 ]; then
    echo "✅ Success!"
    echo "$response" | grep -o '"repositoryId":[0-9]*' | cut -d: -f2 | xargs -I {} echo "Repository ID: {}"
    echo ""
    echo "📝 Next steps:"
    echo "1. Go to http://localhost:3004"
    echo "2. Select '$OWNER/$REPO' from the repository dropdown"
    echo "3. Start asking questions!"
else
    echo "❌ Error: Failed to ingest repository"
    exit 1
fi

