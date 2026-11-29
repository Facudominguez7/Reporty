-- La Defensoría del Pueblo cambió su número de WhatsApp. El teléfono fijo y el correo no cambian.
update public.report_contact_directory
set channel_value = '3764188396'
where municipality = 'Posadas'
  and organization = 'Defensoría del Pueblo'
  and channel_type = 'whatsapp'
  and channel_value = '3764125611';
