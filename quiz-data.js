/* Quiz night questions about Oslo (issue #256, idea 35). One a line: question|right answer|wrong|wrong|wrong|category
 * (p places, h history, t transport, f food, s sport, g the game's own map). The game shows the answers in a shuffled order.
 * Only facts we are sure of; "In the game" questions are about this game's map. Read by PubGames.decode (pub-games.js). */
(function (root) {
  const QUIZ = `
Who painted The Scream?|Edvard Munch|Gustav Vigeland|Hans Gude|Harriet Backer|p
In which park do you find Gustav Vigeland's sculptures?|Frognerparken|Slottsparken|Tøyenparken|St. Hanshaugen|p
Who made the sculptures in the Vigeland park?|Gustav Vigeland|Edvard Munch|Nils Aas|Per Ung|p
What is the tall stone column of bodies in the Vigeland park called?|Monolitten|Obelisken|Tårnet|Søylen|p
What is the small bronze statue of an angry boy in the Vigeland park called?|Sinnataggen|Tigeren|Smågutten|Lille Trille|p
About how many sculptures by Gustav Vigeland stand in the Vigeland park?|More than 200|About 20|About 60|More than 2,000|p
What stands at the west end of Karl Johans gate?|The Royal Palace|Oslo S|The Opera House|Akershus Fortress|p
Which station is at the east end of Karl Johans gate?|Oslo S|Nationaltheatret|Majorstuen|Skøyen|t
What is Oslo's main street, from Oslo S to the Royal Palace?|Karl Johans gate|Storgata|Bogstadveien|Trondheimsveien|p
On the roof of which building can you walk from the ground to the top?|The Opera House|The City Hall|The Parliament|Oslo Cathedral|p
In which year did the Oslo Opera House open?|2008|1998|2003|2013|h
By which bay does the Opera House stand?|Bjørvika|Frognerkilen|Bunnefjorden|Hvervenbukta|p
In which building is the Nobel Peace Prize given out each year?|Oslo City Hall|The Opera House|Akershus Fortress|The Royal Palace|p
On which date is the Nobel Peace Prize given out in Oslo?|10 December|17 May|1 January|24 June|h
What is Holmenkollbakken?|A ski jumping hill|A football stadium|A lake|A metro tunnel|s
Where is the Holmenkollen Ski Museum?|In the base of the ski jump|On Bygdøy|In the City Hall|At Oslo S|s
On which peninsula are the Kon-Tiki, Fram and Folk museums?|Bygdøy|Nesodden|Snarøya|Malmøya|p
Whose raft can you see in the Kon-Tiki Museum?|Thor Heyerdahl's|Fridtjof Nansen's|Roald Amundsen's|Leif Erikson's|p
Which polar ship has its own museum on Bygdøy?|Fram|Titanic|Endurance|Vasa|p
Which old stave church was moved to the Norwegian Folk Museum on Bygdøy?|Gol stave church|Urnes stave church|Heddal stave church|Borgund stave church|h
Which of these Viking ships was dug up in Norway and is kept on Bygdøy?|Oseberg|Vasa|Mary Rose|Skuldelev|h
Which explorer was the first to reach the South Pole, in 1911?|Roald Amundsen|Fridtjof Nansen|Robert Scott|Thor Heyerdahl|h
Who led the first crossing of Greenland on skis, in 1888?|Fridtjof Nansen|Roald Amundsen|Thor Heyerdahl|Carsten Borchgrevink|h
Which river has the waterfalls Nedre Foss and Øvre Foss?|Akerselva|Alna|Lysakerelva|Glomma|p
From which lake does Akerselva flow?|Maridalsvannet|Sognsvann|Bogstadvannet|Østensjøvannet|p
Which lake gives Oslo most of its drinking water?|Maridalsvannet|Sognsvann|Mjøsa|Bogstadvannet|p
What is the forest round Oslo called?|Marka|Vidda|Lia|Heia|p
Which tall TV tower stands at Tryvann, high above the city?|Tryvannstårnet|Kikuttårnet|Oslo Plaza|Holmenkollen kapell|p
What is the bronze tiger outside Oslo S called?|Tigeren|Sinnataggen|Pusen|Kongen|p
Which nickname does Oslo have?|Tigerstaden|Løvebyen|Bjørnebyen|Ulvestaden|h
Which saint is on Oslo's coat of arms?|St. Hallvard|St. Olav|St. Sunniva|St. Nikolaus|h
What was Oslo called from 1624 until 1925?|Christiania (Kristiania)|Bjørvika|Nidaros|Tunsberg|h
Which king gave the city a new name after the great fire of 1624?|Christian IV|Harald Hardråde|Håkon VII|Olav Kyrre|h
In which year did the city get back the name Oslo?|1925|1905|1814|1945|h
Which king do the old sagas say founded Oslo?|Harald Hardråde|Harald Hårfagre|Olav Tryggvason|Christian IV|h
Which fortress by the harbour was begun around 1300 by King Håkon V?|Akershus festning|Fredriksten festning|Oscarsborg festning|Kongsvinger festning|h
What is celebrated in Norway on 17 May?|Constitution Day|Christmas|Midsummer|The King's birthday|h
In which year was the Norwegian constitution signed at Eidsvoll?|1814|1905|1884|1945|h
In which year did Norway leave the union with Sweden?|1905|1814|1925|1945|h
On which date in 1940 did Germany attack Norway?|9 April|8 May|17 May|1 September|h
On which date in 1945 did the German forces in Norway give up?|8 May|17 May|9 April|1 May|h
What is the Norwegian parliament called?|Stortinget|Riksdagen|Folketinget|Alltinget|h
In which year was the University of Oslo founded?|1811|1911|1711|1871|h
Which playwright wrote A Doll's House and spent his last years in Oslo?|Henrik Ibsen|Bjørnstjerne Bjørnson|Knut Hamsun|Jon Fosse|h
Who wrote the words of the national anthem Ja, vi elsker?|Bjørnstjerne Bjørnson|Henrik Ibsen|Henrik Wergeland|Sigrid Undset|h
In which cemetery are Henrik Ibsen and Edvard Munch buried?|Vår Frelsers gravlund|Vestre gravlund|Alfaset gravlund|Østre gravlund|h
Which church is the oldest building still standing in Oslo?|Gamle Aker kirke|Oslo domkirke|Sofienberg kirke|Uranienborg kirke|h
Which island in the Oslofjord has the ruins of a monastery from the 1100s?|Hovedøya|Gressholmen|Lindøya|Bleikøya|h
What was Aker Brygge before it became shops, homes and restaurants?|A shipyard|A railway station|An airport|A prison|h
Which art museum is at the tip of Tjuvholmen?|Astrup Fearnley Museet|MUNCH|The Viking Ship Museum|The Natural History Museum|p
In which year did the new MUNCH museum open in Bjørvika?|2021|2008|2015|2024|h
In which year did the new National Museum open by the City Hall?|2022|2012|2017|2025|h
Where is Oslo's main library, Deichman, that opened in 2020?|Bjørvika|Majorstuen|Grünerløkka|Tøyen|p
Which part of Oslo has the Natural History Museum and the Botanical Garden?|Tøyen|Frogner|Holmenkollen|Bygdøy|p
From which hill is the view in The Scream said to be?|Ekeberg|Grefsenkollen|St. Hanshaugen|Holmenkollen|p
What is the square in front of Oslo S called?|Jernbanetorget|Youngstorget|Stortorvet|Christiania torv|p
On which square does Oslo Cathedral stand?|Stortorvet|Youngstorget|Jernbanetorget|Christiania torv|p
Which shopping street runs from Majorstuen towards the centre?|Bogstadveien|Storgata|Markveien|Torggata|p
What is Barcode in Bjørvika?|A row of tall office buildings|A shopping centre|A bridge|A metro line|p
What is the fjord that Oslo lies at the end of?|Oslofjorden|Hardangerfjorden|Sognefjorden|Trondheimsfjorden|p
About how many people live in Oslo municipality?|About 700,000|About 200,000|About 1.5 million|About 3 million|p
Oslo is both a municipality and a…|County|Country|Island|Kingdom|p
What is the King's official home in Oslo?|The Royal Palace|Skaugum|Oscarshall|Bygdøy kongsgård|h
Who has been King of Norway since 1991?|Harald V|Olav V|Haakon VII|Haakon Magnus|h
Karl Johans gate is named after a king of which two countries?|Sweden and Norway|Denmark and Norway|Sweden and Finland|Norway and Iceland|h
In which year did Oslo hold the Winter Olympics?|1952|1994|1968|1928|s
Which famous cross-country ski race is held in Holmenkollen?|The 50 km|The Birkebeiner|The Vasaloppet|The Engadin|s
In which year were the Nordic World Ski Championships held in Holmenkollen, with the new ski jump?|2011|2002|1997|2019|s
Which football club plays its home games at Intility Arena at Valle Hovin?|Vålerenga|Lyn|Skeid|Rosenborg|s
Which stadium in Oslo is Norway's national football stadium?|Ullevaal stadion|Bislett stadion|Intility Arena|Frogner stadion|s
Which Oslo stadium is famous for athletics and the Bislett Games?|Bislett stadion|Ullevaal stadion|Jordal Amfi|Intility Arena|s
In which sport did Sonja Henie from Oslo win three Olympic gold medals?|Figure skating|Cross-country skiing|Speed skating|Alpine skiing|s
How many times did Grete Waitz win the New York City Marathon?|9|3|5|12|s
What is the big youth football tournament at Ekebergsletta each summer called?|Norway Cup|Oslo Open|Dana Cup|Gothia Cup|s
In which arena does Vålerenga's ice hockey team play?|Jordal Amfi|Ullevaal stadion|Bislett stadion|Intility Arena|s
Which Oslo stadium has a speed skating track on outdoor ice in winter?|Frogner stadion|Ullevaal stadion|Intility Arena|Jordal Amfi|s
Which Oslo football club has the nickname Bohemene?|Vålerenga|Lyn|Skeid|Frigg|s
How far is a full marathon, like the one in Oslo?|42.195 km|21.1 km|30 km|50 km|s
How many players does each team have on the pitch in a normal football match?|11|7|9|13|s
How high above the floor is a basketball hoop?|3.05 m|2.75 m|3.35 m|2.45 m|s
How many pins stand at the end of a bowling lane?|10|9|12|8|s
What is a perfect score in ten-pin bowling?|300|100|250|500|s
How far from the dart board do you stand when you throw in darts (the oche)?|2.37 m|1.73 m|3 m|1.5 m|s
What is the highest score you can get with one dart?|60 (treble 20)|50 (the bull)|40 (double 20)|100|s
Which is Oslo's main airport?|Gardermoen|Fornebu|Torp|Rygge|t
Where was Oslo's main airport until 1998?|Fornebu|Gardermoen|Kjeller|Torp|t
What is the fast airport train called?|Flytoget|Ekspressen|Lyntoget|Pendelen|t
Which company plans the buses, trams, metro and boats in Oslo?|Ruter|Vy|Skyss|AtB|t
What colour are Ruter's city buses in Oslo?|Red|Blue|Green|Yellow|t
Which metro line goes up to Holmenkollen and Frognerseteren?|Line 1|Line 3|Line 4|Line 5|t
How many metro lines does Oslo have?|5|3|7|10|t
Which lake north of the city is the end station of a metro line?|Sognsvann|Mjøsa|Tyrifjorden|Femunden|t
What is Oslo's city bike system called?|Oslo Bysykkel|Oslo Sykkel|Bergen Bysykkel|Ruter Bike|t
The Color Line ferry from Oslo sails to which German city?|Kiel|Hamburg|Rostock|Lübeck|t
Which Danish city can you sail to by ferry from Oslo?|Copenhagen|Aarhus|Odense|Esbjerg|t
Which railway line runs from Oslo to Bergen?|Bergensbanen|Dovrebanen|Sørlandsbanen|Ofotbanen|t
In which municipality is Oslo Airport Gardermoen?|Ullensaker|Oslo|Bærum|Lillestrøm|t
Which road tunnel runs under Akershus Fortress?|Festningstunnelen|Ekebergtunnelen|Svartdalstunnelen|Brynstunnelen|t
What do people in Oslo call the tram?|Trikken|Bussen|Toget|Ferja|t
What do people in Oslo call the metro?|T-banen|Trikken|Toget|Bussen|t
What is Holmenkollbanen?|A metro line|A ferry|A cable car|A bus route|t
What does the S in Oslo S stand for?|Sentralstasjon|Sentrum|Sør|Skøyen|t
What is a lompe?|A soft potato flatbread|A fish cake|A cinnamon bun|A sausage|f
What is on top of a skolebolle?|Custard and coconut|Cinnamon and sugar|Brown cheese|Jam and cream|f
Which chocolate maker has its factory at Rodeløkka in Oslo?|Freia|Nidar|Galaxy|Toblerone|f
What is fårikål made of?|Mutton and cabbage|Pork and potatoes|Fish and rice|Beef and beans|f
What is lutefisk?|Dried fish soaked in lye|Smoked salmon|Fried herring|Fish soup|f
What must Norwegian akevitt be flavoured with?|Caraway or dill|Juniper|Mint|Liquorice|f
What is pinnekjøtt?|Salted, dried lamb ribs|Pork belly|Reindeer stew|Meatballs|f
Where in Norway can you buy wine to take home?|Vinmonopolet|Any kiosk|The petrol station|The post office|f
What flavour is the Norwegian soft drink Solo?|Orange|Lemon|Pear|Raspberry|f
What is brunost?|A sweet brown cheese|A dark bread|A beer|A brown sauce|f
Which food hall by Akerselva at Vulkan opened in 2012?|Mathallen|Bislett Mat|Torvhallen|Fiskehallen|f
Which dish do many Norwegians eat on Friday evenings?|Tacos|Lutefisk|Fårikål|Rakfisk|f
What is a pølse i lompe?|A hot dog in a potato flatbread|A fish cake in bread|A waffle with jam|A meatball soup|f
What is Kvikk Lunsj?|A chocolate bar|A sandwich|A soft drink|A breakfast cereal|f
Which of these is a Norwegian Christmas biscuit?|Krumkake|Croissant|Baklava|Churros|f
What is rakfisk?|Fermented fish|Fried fish|Fish balls|Smoked eel|f
What do you call the Norwegian bun with cinnamon?|Kanelbolle|Rosinbolle|Wienerbrød|Lefse|f
What is the Norwegian Christmas soft drink called?|Julebrus|Påskebrus|Sommerbrus|Vinterbrus|f
In the game, at which square is your flat?|Haarklous plass|Olaf Ryes plass|Schous plass|Birkelunden|g
In the game, in which part of Oslo is your home?|Torshov|Frogner|Holmenkollen|Bygdøy|g
In the game, where do you play table tennis against Ola?|Schous plass|Birkelunden|Olaf Ryes plass|Torshovparken|g
In the game, which two halls have badminton?|Grefsenhallen and Hovseterhallen|Jordal and Grünerhallen|Lorenhallen and Valle Hovin|Bislett and Ullevaal|g
In the game, which two parks have disc golf?|Torshovdalen and Muselunden|Frognerparken and Slottsparken|Tøyenparken and Sofienbergparken|Birkelunden and Olaf Ryes plass|g
In the game, which ice rinks have hockey goals?|Frogner, Voldsløkka and Jar|Spikersuppa and Tøyen|Storo and Tøyen|Only Spikersuppa|g
In the game, where does the hostage rescue mission start?|Haarklous plass 17A|Oslo S|Akershus festning|Grefsenkollen|g
In the game, how much does the machine pay for an empty bottle?|2 kr|1 kr|5 kr|10 kr|g
In the game, where is the hatch down to the tunnels under Oslo?|Outside the 7-Eleven in Storgata|In Torshovparken|At Oslo S|Under the Opera|g
In the game, in which street is the minigolf bar?|Møllergata|Bogstadveien|Grønlandsleiret|Kirkeveien|g
In the game, on which slope do you ski and run slalom?|Grefsenkleiva|Tryvann|Holmenkollen|Korketrekkeren|g
In the game, on which river do you paddle a kayak?|Akerselva|Alna|Lysakerelva|Ljanselva|g
In the game, where does the mushroom wizard Sopp-Sigvald stand?|By Kniwi Storgata|At Oslo S|On the Opera roof|In Frognerparken|g
In the game, which climbing gym is at Myrens verksted?|Klatreverket Torshov|Vulkan klatresenter|Brak Buldring|Klatreverket Løren|g
In the game and in real life, what is the address of Oslo politihus?|Grønlandsleiret 44|Karl Johans gate 1|Storgata 33|Tøyengata 2|g
In the game, what is the old prison behind the police station called?|Botsen|Ila|Bastøy|Ullersmo|g
In the game, how many rubber ducks are hidden in the tunnels?|12|5|20|100|g
In the game, what does the man by the tiger at Oslo S ask you for?|A few kroner|A cigarette|The way|A train ticket|g
In the game, which park has the stone mausoleums that lead down to the catacombs?|Torshovdalen|Frognerparken|Slottsparken|St. Hanshaugen|g
In the game, where is Construction City?|Ulven|Bjørvika|Fornebu|Skøyen|g
In the game, which bar has the bowling lanes?|Billy Bob's|Oche|Himkok|Baba Bar|g
In the game, which pub in Vogts gate has quiz night?|Lincoln Sports Bar|Himkok|Baba Bar|Oche|g
In the game, which is the football pitch next to your home?|Haarklous plass fotballbane|Ullevaal stadion|Bislett stadion|Frogner stadion|g
In the game, where do you jump on skis?|Holmenkollen|Grefsenkleiva|Bislett|Ekeberg|g
In the game, where do you take the day ticket in a climbing gym?|At the reception|From a machine on the street|On the metro|At Oslo S|g
`;
  if (typeof module === 'object' && module.exports) module.exports = QUIZ;else root.QUIZ = QUIZ;
})(typeof window === 'undefined' ? globalThis : window);
