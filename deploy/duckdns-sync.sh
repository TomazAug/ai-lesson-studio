#!/usr/bin/env bash
# Reafirma o IP do dominio no DuckDNS.
#
# Sem isto, abrir o painel do DuckDNS de outra rede e clicar em "update ip"
# reaponta o dominio para o IP daquele navegador e derruba o acesso. Chamado do
# proprio servidor, o endpoint usa o IP de origem — o correto.
#
# A API do DuckDNS cai de vez em quando (502). Isso e inofensivo: o registro
# anterior continua valendo. Por isso tentamos algumas vezes e so registramos
# ruido quando ha falha real.
set -uo pipefail
cd "$(dirname "$0")/.."

ENV=deploy/.env
LOG=/var/log/duckdns-als.log
TOKEN=$(grep '^DUCKDNS_TOKEN=' "$ENV" 2>/dev/null | cut -d= -f2- || true)
DOMAIN=$(grep '^ALS_DOMAIN=' "$ENV" 2>/dev/null | cut -d= -f2- | sed 's/\.duckdns\.org$//' || true)

log() { echo "$(date -Is) $*" >> "$LOG"; }

if [ -z "$TOKEN" ] || [ -z "$DOMAIN" ]; then
  log "ERRO: token ou dominio ausente em $ENV"
  exit 1
fi

# Mantem o log pequeno: e um cron de 5 em 5 minutos.
if [ -f "$LOG" ] && [ "$(stat -c %s "$LOG")" -gt 262144 ]; then
  tail -n 200 "$LOG" > "$LOG.tmp" && mv "$LOG.tmp" "$LOG"
fi

for attempt in 1 2 3; do
  RESP=$(curl -s --max-time 20 "https://www.duckdns.org/update?domains=${DOMAIN}&token=${TOKEN}" || echo "curl-falhou")
  if [ "$RESP" = "OK" ]; then
    # Sucesso e o caso comum: so registra uma vez por dia, para o log nao crescer.
    MARK="/tmp/.duckdns-als-ok-$(date +%F)"
    [ -f "$MARK" ] || { log "ok (${DOMAIN})"; : > "$MARK"; }
    exit 0
  fi
  sleep $((attempt * 5))
done

log "FALHOU apos 3 tentativas: $(echo "$RESP" | tr -d '\n' | head -c 80)"
exit 1
