#!/usr/bin/env bash
# Liga os jobs automáticos do banco.
#   teste:    só a fila do WhatsApp (o que VOCÊ agendar no ensaio)
#   producao: todos, inclusive lembrete, aniversário e recuperação
# Desligar tudo: ./05-ligar-jobs.sh --desligar
. "$(dirname "$0")/lib.sh"
exige_env
if [ "${1:-}" = --desligar ]; then
  echo "select cron.alter_job(jobid, active := false) from cron.job;" | sql_vps -o /dev/null
  passo "Todos desligados."; exit 0
fi
if [ "$(valor AMBIENTE)" = producao ]; then
  confirma "Os jobs vão mandar WhatsApp e push para clientes DE VERDADE.
Só siga se: o domínio já aponta para cá, o salão já leu o QR e os jobs da nuvem já foram desligados." ligar
  filtro=true
else
  aviso "ensaio: só a fila do WhatsApp. Aniversário, lembrete e recuperação ficam desligados, porque a cópia tem clientes reais."
  filtro="jobname in ('whatsapp-drain', 'whatsapp-unstick')"
fi
echo "select cron.alter_job(jobid, active := ($filtro)) from cron.job;" | sql_vps -o /dev/null
echo "select '  ' || case when active then 'ligado    ' else 'desligado ' end || jobname from cron.job order by active desc, jobname;" | sql_vps -At
