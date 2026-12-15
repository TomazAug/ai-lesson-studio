#!/usr/bin/env bash
#
# Roda NO SERVIDOR, dentro de /opt/ai-lesson-studio.
#
# Regra de ouro: este script so pode enxergar o projeto compose
# "ai-lesson-studio". Qualquer outra stack no host fica intocada — inclusive
# durante um redeploy.
#
#   ./deploy/remote-deploy.sh            build + up (redeploy normal)
#   ./deploy/remote-deploy.sh logs       acompanha os logs
#   ./deploy/remote-deploy.sh status     estado atual
#   ./deploy/remote-deploy.sh stop       para SO esta stack
#
set -euo pipefail

cd "$(dirname "$0")/.."
PROJECT=ai-lesson-studio
COMPOSE=(docker compose -p "$PROJECT" -f deploy/docker-compose.prod.yml)

# --------------------------------------------------------------- salvaguardas
# Um redeploy daqui nunca pode derrubar outra stack. Antes e depois, tiramos uma
# foto dos containers que NAO sao nossos e conferimos que nada mudou.
snapshot_others() {
  docker ps --format '{{.Names}}\t{{.State}}\t{{.RunningFor}}' 2>/dev/null \
    | grep -v -E '^als-' | sort || true
}

assert_others_untouched() {
  local before="$1" after
  after="$(snapshot_others)"
  if [[ "$before" != "$after" ]]; then
    echo
    echo "!! ATENCAO: containers de outros projetos mudaram de estado."
    echo "--- antes ---"; echo "$before"
    echo "--- depois ---"; echo "$after"
    return 1
  fi
  local count
  count=$(echo "$after" | grep -c . || true)
  echo "Outras stacks intactas (${count} container(es) de terceiros inalterados)."
}

require_env() {
  if [[ ! -f deploy/.env ]]; then
    echo "Falta deploy/.env. Copie deploy/.env.example e preencha." >&2
    exit 1
  fi
  if ! grep -q '^APP_PASSWORD=.\+' deploy/.env; then
    echo "APP_PASSWORD vazia em deploy/.env — o app se recusa a subir em producao." >&2
    exit 1
  fi
}

cmd_deploy() {
  require_env
  local before; before="$(snapshot_others)"

  echo "==> build (somente a imagem desta stack)"
  "${COMPOSE[@]}" build

  echo
  echo "==> subindo"
  # --remove-orphans fica de fora de proposito: com escopo de projeto ele
  # removeria containers "orfaos" do projeto, e nao queremos surpresas.
  "${COMPOSE[@]}" up -d

  echo
  echo "==> aguardando ficar saudavel"
  local tries=0
  until [[ "$(docker inspect -f '{{.State.Health.Status}}' als-app 2>/dev/null || echo starting)" == "healthy" ]]; do
    tries=$((tries + 1))
    if (( tries > 60 )); then
      echo "als-app nao ficou healthy em 5 minutos. Ultimos logs:" >&2
      "${COMPOSE[@]}" logs --tail 40 app >&2
      exit 1
    fi
    sleep 5
  done
  echo "als-app: healthy"

  echo
  assert_others_untouched "$before"

  echo
  cmd_status
}

cmd_status() {
  echo "==> containers desta stack"
  "${COMPOSE[@]}" ps
  echo
  echo "==> outras stacks no host (nao gerenciadas por este projeto)"
  snapshot_others
}

case "${1:-deploy}" in
  deploy) cmd_deploy ;;
  logs)   "${COMPOSE[@]}" logs -f --tail 100 ;;
  status) cmd_status ;;
  stop)
    before="$(snapshot_others)"
    "${COMPOSE[@]}" stop
    assert_others_untouched "$before"
    ;;
  *) echo "uso: $0 [deploy|logs|status|stop]" >&2; exit 2 ;;
esac
