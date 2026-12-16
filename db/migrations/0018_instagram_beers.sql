-- Las 3 próximas de ejemplo (Lager de la Frontera, IPA del Desierto, Ámbar de Piloncillo) se cambian por los
-- estilos que la marca ya enseña en Instagram (GOAT IPA, Lager de la Casa, Blonde Ale de Melón; la semilla las
-- agrega desde content/beers.ts). Las de ejemplo se ocultan, no se borran, y solo si nadie las editó en el panel
-- (siguen con su nombre de ejemplo y en "coming-soon").
update beers set status = 'hidden', updated_at = now()
where status = 'coming-soon'
  and (id, name) in (('lager-frontera', 'Lager de la Frontera'), ('ipa-desierto', 'IPA del Desierto'), ('ambar-piloncillo', 'Ámbar de Piloncillo'));
