-- Remarcação (1/2): tipo de mensagem do WhatsApp para avisar o novo horário.
-- Fica numa migration própria porque um valor novo de enum só pode ser usado
-- depois do commit da transação que o criou.
alter type public.whatsapp_message_kind add value if not exists 'reschedule_notice';
