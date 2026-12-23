-- Ficha real de la GOAT IPA (cliente, 2026-12-22): 5% ABV, 55 IBU, descripción, notas y foto. Sigue "próximamente".
-- Solo si nadie la editó en el panel (conserva el texto con que nació); en una base nueva la pone la semilla.
update beers set
  tagline = 'Para los amantes del gusto adquirido: el amargor.',
  description = 'Una IPA en equilibrio entre el amargor, el dulzor de las maltas caramelo y la sensación alcohólica. Por eso sus 55 IBU no saturan el paladar y resulta una cerveza muy bebible, con sabor a frutas tropicales y leves matices cítricos.',
  specs = '{"abv":5,"ibu":55,"srm":0,"volumeMl":355}'::jsonb,
  notes = '[{"id":"amargor","title":"Amargor en equilibrio","body":"55 IBU que se sienten sin saturar el paladar."},{"id":"maltas","title":"Maltas caramelo","body":"Su dulzor le hace contrapeso al lúpulo."},{"id":"tropical","title":"Fruta tropical","body":"Maracuyá, mango y papaya."},{"id":"citricos","title":"Cítricos","body":"Leves matices de lima-limón y naranja."}]'::jsonb,
  image = '{"src":"/media/beers/goat-ipa.jpg","alt":"Copa de GOAT IPA color ámbar con una corona alta de espuma, recién servida de barril","width":800,"height":1600}'::jsonb,
  translations = '{"en":{"style":"India Pale Ale","tagline":"For lovers of an acquired taste: bitterness.","description":"An IPA that balances bitterness, caramel malt sweetness and a touch of alcohol warmth. That''s why its 55 IBU never overwhelm the palate: it''s a very drinkable beer, with tropical fruit flavor and light citrus hints.","notes":[{"id":"amargor","title":"Balanced bitterness","body":"55 IBU you can feel without tiring your palate."},{"id":"maltas","title":"Caramel malts","body":"Their sweetness is the counterweight to the hops."},{"id":"tropical","title":"Tropical fruit","body":"Passion fruit, mango and papaya."},{"id":"citricos","title":"Citrus","body":"Light hints of lemon-lime and orange."}],"imageAlt":"Glass of amber GOAT IPA with a tall head of foam, freshly poured from the tap"}}'::jsonb,
  updated_at = now()
where id = 'goat-ipa'
  and description = 'La IPA de la casa: dorada, lupulada y con el carácter de la cabra. Receta, números y fecha de salida por confirmar.'
  and tagline = 'El sabor que deja huella.';
