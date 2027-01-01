// What is asked for a folder, and which of the made-up answers is taken. Well-known titles only.
// [folder below the chosen one, videos in it, minutes of the first one, "title|year|season|kind|anime" or nothing, chosen or nothing]
const eps = (f, n = 8) => Array.from({ length: n }, (_, i) => f.replace('##', String(i + 1).padStart(2, '0')));
module.exports = [
  // plain names
  ['Breaking Bad', eps('Season 1/Breaking Bad S01E##.mkv'), 47, 'Breaking Bad||series|', 'tv-Breaking-Bad-2008'],
  ['breaking_bad', eps('breaking bad s01e##.mkv'), 47, 'breaking bad||series|', 'tv-Breaking-Bad-2008'],
  ['Better Call Saul', eps('S01/##.mkv'), 47, 'Better Call Saul||series|', 'tv-Better-Call-Saul-2015'],
  ['Sherlock', eps('Sherlock - 1x##.mkv', 3), 88, 'Sherlock||series|', 'tv-Sherlock-2010'],
  ['Friends', eps('Friends S01E##.avi', 24), 22, 'Friends||series|', 'tv-Friends-1994'],
  ['The Office', eps('The Office S02E##.mkv', 20), 22, 'The Office||series|', null], // two that everybody knows
  ['The Office US', eps('The Office US S02E##.mkv', 20), 22, 'The Office US||series|', 'tv-The-Office-2005'],
  ['The Office (2005)', eps('S02E##.mkv', 20), 22, 'The Office|2005|series|', 'tv-The-Office-2005'],
  ['The Office (UK)', eps('S01E##.mkv', 6), 29, 'The Office||series|', null],
  ['Chernobyl', eps('Chernobyl.S01E##.mkv', 5), 60, 'Chernobyl||series|', 'tv-Chernobyl-2019'],
  ['24', eps('24 S01E##.mkv', 24), 42, '24||series|', 'tv-24-2001'],
  ['Shogun', eps('Shogun S01E##.mkv', 10), 55, 'Shogun||series|', 'tv-Sh-gun-2024'],
  ['Star Trek', eps('Star Trek S01E##.mkv'), 45, 'Star Trek||series|', null], // several begin like that
  ['Marvels Daredevil', eps('Marvels Daredevil S01E##.mkv'), 50, 'Marvels Daredevil||series|', 'tv-Marvel-s-Daredevil-2015'],
  // known there by another name
  ['ما وراء الطبيعة', eps('الحلقة ##.mkv', 6), 45, 'ما وراء الطبيعة||series|', 'tv-Paranormal-2020'], ['La Casa de Papel', eps('La Casa de Papel S01E##.mkv'), 50, 'La Casa de Papel||series|', 'tv-Money-Heist-2017'],
  // names of releases
  ['Breaking.Bad.S02.1080p.BluRay.x265-GRP', eps('Breaking.Bad.S02E##.1080p.BluRay.x265-GRP.mkv'), 47, 'Breaking Bad||2|series|', 'tv-Breaking-Bad-2008-s2'],
  ['Breaking.Bad.S01-S05.COMPLETE.720p.WEB-DL.x264-GRP', eps('Season 1/Breaking.Bad.S01E##.mkv'), 47, 'Breaking Bad||series|', 'tv-Breaking-Bad-2008'],
  ['Breaking Bad The Complete Series 1080p', eps('Season 1/S01E##.mkv'), 47, 'Breaking Bad||series|', 'tv-Breaking-Bad-2008'],
  ['Breaking Bad Season 1-5 Complete', eps('Season 1/S01E##.mkv'), 47, 'Breaking Bad||series|', 'tv-Breaking-Bad-2008'],
  ['Game_of_Thrones_S01_720p_HDTV', eps('Game_of_Thrones_S01E##.mkv', 10), 55, 'Game of Thrones||1|series|', 'tv-Game-of-Thrones-2011-s1'],
  ['Stranger.Things.2016.S01.2160p.NF.WEB-DL.DDP5.1.HDR.HEVC-GRP', eps('Stranger.Things.S01E##.mkv'), 50, 'Stranger Things|2016|1|series|', 'tv-Stranger-Things-2016'],
  ['The.Last.of.Us.S01E03.1080p.WEB.H264-GRP', ['The.Last.of.Us.S01E03.1080p.WEB.H264-GRP.mkv'], 76, 'The Last of Us||1|series|', 'tv-The-Last-of-Us-2023'],
  ['Battlestar.Galactica.2003.S01.DVDRip.XviD', eps('bsg.s01e##.avi'), 43, 'Battlestar Galactica|2003|1|series|', 'tv-Battlestar-Galactica-2003'],
  ['Battlestar.Galactica.S01.DVDRip', eps('bsg.s01e##.avi'), 43, 'Battlestar Galactica||1|series|', null],
  ['House.of.Cards.2013.S03.1080p.NF.WEBRip', eps('House.of.Cards.S03E##.mkv'), 50, 'House of Cards|2013|3|series|', 'tv-House-of-Cards-2013'],
  ['House of Cards', eps('House of Cards S01E##.mkv'), 50, 'House of Cards||series|', 'tv-House-of-Cards-2013'],
  ['Dark.Matter.S01.1080p', eps('Dark.Matter.S01E##.mkv'), 45, 'Dark Matter||1|series|', null],
  ['Dark.S01.GERMAN.1080p.WEBRip', eps('Dark.S01E##.mkv'), 50, 'Dark||1|series|', 'tv-Dark-2017'],
  ['www.example.com - Severance.S01.1080p.WEB', eps('Severance.S01E##.mkv'), 50, 'Severance||1|series|', 'tv-Severance-2022'],
  ['Avatar The Last Airbender (2005) S01', eps('Avatar S01E##.mkv'), 23, 'Avatar The Last Airbender|2005|1|series|', 'tv-Avatar-The-Last-Airbender-2005'],
  // seasons
  ['Breaking Bad/Season 1', eps('Breaking Bad S01E##.mkv'), 47, 'Breaking Bad||1|series|', 'tv-Breaking-Bad-2008-s1'],
  ['Breaking Bad/S02', eps('##.mkv'), 47, 'Breaking Bad||2|series|', 'tv-Breaking-Bad-2008-s2'],
  ['Breaking Bad/Season 3', eps('S03E##.mkv'), 47, 'Breaking Bad||3|series|', 'tv-Breaking-Bad-2008'], // without one of its own
  ['Sherlock (2010)/Season 2', eps('S02E##.mkv', 3), 88, 'Sherlock|2010|2|series|', 'tv-Sherlock-2010'],
  ['Season 1', eps('S01E##.mkv'), 47], ['Series/Season 1', eps('S01E##.mkv'), 47],
  ['Breaking Bad/Extras', eps('Extra ##.mkv', 3), 5], ['Breaking Bad/Specials', eps('S00E##.mkv', 3), 5],
  // anime
  ['[SubGroup] Shingeki no Kyojin [1080p]', eps('[SubGroup] Shingeki no Kyojin - ## [1080p].mkv', 25), 24, 'Shingeki no Kyojin||series|anime', 'ani-Attack-on-Titan-2013'],
  ['Attack on Titan/Season 2', eps('[SubGroup] Attack on Titan S2 - ##.mkv', 12), 24, 'Attack on Titan||2|series|anime', 'ani-Attack-on-Titan-Season-2-2017'],
  ['Attack on Titan', eps('Season 1/[SubGroup] Attack on Titan - ##.mkv', 25), 24, 'Attack on Titan||series|anime', 'ani-Attack-on-Titan-2013'],
  ['Demon Slayer', eps('[SubGroup] Demon Slayer - ##.mkv', 26), 24, 'Demon Slayer||series|anime', 'ani-Demon-Slayer-Kimetsu-no-Yaiba-2019'],
  ['[SubGroup] Fullmetal Alchemist Brotherhood (BD 1080p)', eps('[SubGroup] Fullmetal Alchemist Brotherhood - ##.mkv', 64), 24, 'Fullmetal Alchemist Brotherhood||series|anime', 'ani-Fullmetal-Alchemist-Brotherhood-2009'],
  ['[SubGroup] Hunter x Hunter', eps('[SubGroup] Hunter x Hunter - ##.mkv', 40), 24, 'Hunter x Hunter||series|anime', null], // 1999 or 2011?
  ['[SubGroup] Hunter x Hunter (2011)', eps('[SubGroup] Hunter x Hunter - ##.mkv', 40), 24, 'Hunter x Hunter|2011|series|anime', 'ani-Hunter-x-Hunter-2011-2011'],
  ['One Piece', eps('One Piece - ##.mkv', 40), 24, 'One Piece||series|', null], // the anime or the series with actors?
  ['[SubGroup] One Piece', eps('[SubGroup] One Piece - ##.mkv', 40), 24, 'One Piece||series|anime', 'ani-One-Piece-1999'],
  ['Naruto Shippuden', eps('[SubGroup] Naruto Shippuden - ##.mkv', 40), 24, 'Naruto Shippuden||series|anime', 'ani-Naruto-Shippuden-2007'],
  ['Naruto/Movies', eps('Movie ##.mkv', 3), 90],
  ['Steins Gate', eps('[SubGroup] Steins;Gate - ##.mkv', 24), 24, 'Steins Gate||series|anime', 'ani-Steins-Gate-2011'],
  ['SPYxFAMILY', eps('[SubGroup] SPYxFAMILY - ##.mkv', 12), 24, 'SPYxFAMILY||series|anime', 'ani-SPY-x-FAMILY-2022'],
  ['Berserk', eps('[SubGroup] Berserk - ##.mkv', 25), 24, 'Berserk||series|anime', 'ani-Berserk-1997'], // as many episodes
  ['Cowboy Bebop', eps('Cowboy Bebop - ##.mkv', 26), 24, 'Cowboy Bebop||series|', 'ani-Cowboy-Bebop-1998'],
  ['[SubGroup] Kimi no Na wa. [BD 1080p]', ['[SubGroup] Kimi no Na wa. [BD 1080p].mkv'], 107, 'Kimi no Na wa||film|anime', 'ani-Your-Name-2016'],
  ['مذكرة الموت', eps('الحلقة ##.mkv', 37), 23, 'مذكرة الموت||series|', 'ani-Death-Note-2006'],
  // films
  ['Inception', ['Inception.mkv'], 148, 'Inception||film|', 'film-Inception'],
  ['Inception.2010.1080p.BluRay.x264-GRP', ['Inception.2010.1080p.BluRay.x264-GRP.mkv'], 148, 'Inception|2010|film|', 'film-Inception'],
  ['Inception (2011)', ['a.mkv'], 148, 'Inception|2011|film|', 'film-Inception'], // a year beside it happens
  ['Inception (1995)', ['a.mkv'], 148, 'Inception|1995|film|', null],
  ['The Dark Knight (2008) [1080p]', ['The Dark Knight.mp4', 'Sample/sample.mkv'], 152, 'The Dark Knight|2008|film|', 'film-The-Dark-Knight'],
  ['The Matrix', ['The Matrix CD1.avi', 'The Matrix CD2.avi'], 68, 'The Matrix||film|', 'film-The-Matrix'],
  ['Dune', ['Dune.mkv'], 155, 'Dune||film|', null], ['Dune (2021)', ['Dune.mkv'], 155, 'Dune|2021|film|', 'film-Dune-2021-film'],
  ['Dune ', ['Dune.2021.2160p.WEB-DL.mkv'], 155, 'Dune|2021|film|', 'film-Dune-2021-film'], // the video knows the year
  ['Dune Part 2 2024 1080p', ['film.mkv'], 166, 'Dune Part 2|2024|film|', 'film-Dune-Part-Two'],
  ['The Lion King', ['The Lion King.mkv'], 88, 'The Lion King||film|', 'film-The-Lion-King'], ['The Lion King 2019', ['x.mkv'], 118, 'The Lion King|2019|film|', 'film-The-Lion-King-2019-film'],
  ['Wall-E', ['Wall-E.mkv'], 98, 'Wall-E||film|', 'film-WALL-E'], ['Blade Runner 2049 (2017)', ['x.mkv'], 164, 'Blade Runner 2049|2017|film|', 'film-Blade-Runner-2049'],
  ['Blade.Runner.1982.Final.Cut.1080p', ['x.mkv'], 117, 'Blade Runner|1982|film|', 'film-Blade-Runner'],
  ['2012 (2009)', ['2012.mkv'], 158, '2012|2009|film|', 'film-2012-film'], ['1917.2019.1080p.BluRay', ['1917.mkv'], 119, '1917|2019|film|', 'film-1917-2019-film'],
  ['Wonder Woman 1984', ['x.mkv'], 151, 'Wonder Woman|1984|film|', 'film-Wonder-Woman-1984'], ['Oceans Eleven 2001', ['x.mkv'], 117, 'Oceans Eleven|2001|film|', 'film-Ocean-s-Eleven'],
  ['The Godfather', ['The Godfather.mkv', 'Extras/The Making of.mkv'], 175, 'The Godfather||film|', 'film-The-Godfather'],
  ['The Godfather Part II', ['x.mkv'], 202, 'The Godfather Part II||film|', 'film-The-Godfather-Part-II'], ['The Godfather 2', ['x.mkv'], 202, 'The Godfather 2||film|', null],
  ['Titanic', ['Titanic.mkv'], 195, 'Titanic||film|', null], ['Amelie', ['Amelie.mkv'], 122, 'Amelie||film|', 'film-Am-lie'],
  ['Fargo', ['Fargo.mkv'], 98, 'Fargo||film|', 'film-Fargo-1996-film'], ['Fargo ', eps('Fargo S01E##.mkv', 10), 55, 'Fargo||series|', 'tv-Fargo-2014'],
  ['Spider-Man No Way Home', ['x.mkv'], 148, 'Spider-Man No Way Home||film|', 'film-Spider-Man-No-Way-Home'],
  ['Interview', ['a.mkv', 'b.mkv'], 12, 'Interview||series|', null], // some series nobody knows
  // two or three long ones may be either: only when one of the two is there
  ['Peaky Blinders', ['a.mkv', 'b.mkv'], 55, 'Peaky Blinders||any|', 'tv-Peaky-Blinders-2013'], ['Wadjda', ['one.mkv', 'two.mkv'], 50, 'Wadjda||any|', 'film-Wadjda'],
  ['Fargo   ', ['one.mkv', 'two.mkv'], 98, 'Fargo||any|', null],
  // general names, collections, private things: nothing is asked
  ...['Movies', 'Films', 'Series', 'TV Shows', 'Anime', 'Videos', 'Downloads', 'New folder', 'New folder (2)', 'My Movies', 'Extras', 'Subs', 'Specials', 'Movies 4K', 'Movies & Series', 'Films and TV', 'أفلام ومسلسلات', 'Kids', 'أفلام', 'مسلسلات', 'أنمي', 'مجلد جديد', 'Season 01', 'Family', 'Camera Roll']
    .map(n => [n, ['x.mkv'], 100]),
  ['Christopher Nolan', ['Inception (2010)/a.mkv', 'The Dark Knight (2008)/a.mkv', 'Dunkirk (2017)/a.mkv'], 148],
  ['Harry Potter', eps('Harry Potter and the ## (2001)/a.mkv', 8), 150], ['Marvel', ['Iron Man (2008).mkv', 'Thor (2011).mkv', 'Ant-Man (2015).mkv'], 126],
  ['Stuff', ['Breaking Bad/a S01E01.mkv'], 47], ['The Matrix Collection', ['The Matrix (1999)/a.mkv', 'The Matrix Reloaded (2003)/a.mkv'], 136],
  ['Trip', ['IMG_2041.mov', 'IMG_2042.mov', 'VID_20230401_1200.mp4'], 1], ['2023', ['20230401_120000.mp4'], 1], ['2019', ['a.mp4'], 1], ['Inception', [], null],
  // season folders with a name of their own: a series, not a collection
  ['Some Folder', [...eps('Dark S01/a S01E##.mkv'), ...eps('Dark S02/a S02E##.mkv')], 50, 'Dark||series|', 'tv-Dark-2017'],
  ['general', [...eps('Breaking Bad S01/S01E##.mkv'), ...eps('Breaking Bad S02/S02E##.mkv')], 47, 'Breaking Bad||series|', 'tv-Breaking-Bad-2008'],
  ['Series', [...eps('Dark Season 1/##.mkv'), ...eps('Dark Season 2/##.mkv')], 50, 'Dark||series|', 'tv-Dark-2017'],
  ['07', [...eps('Sherlock S01/##.mkv'), ...eps('Sherlock S02/##.mkv'), 'Extras/a.mkv'], 88, 'Sherlock||series|', 'tv-Sherlock-2010'],
  ['Series ', [...eps('Dark S01/##.mkv'), ...eps('Sherlock S01/##.mkv')], 50], ['Series  ', [...eps('Dark S01/##.mkv'), ...eps('Dark S02/##.mkv'), 'Dune/a.mkv', 'Titanic/a.mkv'], 50], ['Series   ', eps('Dark S01/##.mkv'), 50],
  ['general ', [...eps('Season 1/##.mkv'), ...eps('Season 2/##.mkv')], 47],
  ['Breaking Bad  ', [...eps('الموسم الأول/##.mkv'), ...eps('الموسم الثاني/##.mkv')], 47, 'Breaking Bad||series|', 'tv-Breaking-Bad-2008'],
  // The videos, or the seasons, name another title than the folder: theirs is asked, never its own name, which may be a person's.
  ['Some Person', [...eps('Dark S01/##.mkv'), ...eps('Dark S02/##.mkv')], 50, 'Dark||series|', 'tv-Dark-2017'], ['Some Person ', eps('Dark S01E##.mkv'), 50, 'Dark||series|', 'tv-Dark-2017'],
  ['Some Person  ', eps('Season 1/Dark S01E##.mkv'), 50, 'Dark||series|', 'tv-Dark-2017'], ['Some Person/Season 1', eps('Dark S01E##.mkv'), 50, 'Dark||1|series|', 'tv-Dark-2017'],
  ['Some Person 2019', ['Inception.2010.1080p.mkv'], 148, 'Inception|2010|film|', 'film-Inception'], ['Some Person 1', eps('Season 1/Sherlock.1080p.Part ##.mkv'), 88, 'Sherlock||series|', 'tv-Sherlock-2010'],
  ['Attack on Titan  ', eps('[SubGroup] Shingeki no Kyojin - ##.mkv', 25), 24, 'Shingeki no Kyojin||series|anime', 'ani-Attack-on-Titan-2013'],
  // a season whose videos say nothing, in a folder where the other seasons, or their videos, do: [..., what else lies beside it]
  ['Some Person/Season 4', eps('S04E##.mkv'), 50, 'Dark||4|series|', 'tv-Dark-2017', undefined, eps('Season 2/Dark S02E##.mkv')], ['Some Person/Season 5', eps('##.mkv'), 50, 'Dark||5|series|', 'tv-Dark-2017', undefined, [...eps('Dark S02/##.mkv'), ...eps('Dark S03/##.mkv')]],
  ['Some Person/Season 6', eps('S06E##.mkv'), 50, undefined, undefined, undefined, ['Season 2/Dark S02E01.mkv', 'Season 2/Friends S02E02.mkv', 'Season 3/Sherlock S03E01.mkv']], ['Game of Thrones/Season 2', eps('S02E##.mkv'), 55, 'Game of Thrones||2|series|', 'tv-Game-of-Thrones-2011-s2', undefined, eps('Season 1/Game of Thrones S01E##.mkv')],
  // the same when the name comes from further up, through "Series", "TV" or "01": [..., what lies in the first folder]
  ['Some Person/Series/Season 1', eps('##.mkv'), 50, 'Dark||1|series|', 'tv-Dark-2017', undefined, eps('Series/Season 2/Dark S02E##.mkv')], ['Some Person/Series/Season 2', eps('S02E##.mkv'), 50, undefined, undefined, undefined, eps('Dark S01/##.mkv')],
  ['Some Person/TV', eps('S01E##.mkv'), 50], ['Some Person/01', eps('##.mkv'), 50, 'Dark||series|', 'tv-Dark-2017', undefined, eps('02/Dark S02E##.mkv')],
  ['Some Person/Series/Season 3', eps('##.mkv'), 50, undefined, undefined, undefined, ['Series/Season 4/Dark S04E01.mkv', 'Series/Season 5/Friends S05E01.mkv', 'Series/Season 6/Sherlock S06E01.mkv']], ['Some Person/02', eps('##.mkv'), 50, undefined, undefined, undefined, ['01/Dark S01E01.mkv', '01/Friends S01E02.mkv', '01/Sherlock S01E03.mkv']],
  ['Breaking Bad/Series/Season 1', eps('##.mkv'), 47, 'Breaking Bad||1|series|', 'tv-Breaking-Bad-2008-s1'], ['Breaking Bad/TV/Season 2', eps('S02E##.mkv'), 47, 'Breaking Bad||2|series|', 'tv-Breaking-Bad-2008-s2', undefined, eps('TV/Season 1/Breaking Bad S01E##.mkv')], ['Breaking Bad/Series', eps('S01E##.mkv'), 47], ['Breaking Bad/01', eps('##.mkv'), 47, 'Breaking Bad||series|', 'tv-Breaking-Bad-2008'],
  // several titles, or names that may be no titles at all: nothing
  ['Some Person   ', ['Dark S01E01.mkv', 'Friends S01E02.mkv', 'Sherlock S01E03.mkv'], 50], ['Some Person/Season 2', ['Dark S02E01.mkv', 'Friends S02E02.mkv', 'Sherlock S02E03.mkv'], 50],
  ['Some Person 2017', ['Birthday party 2017.mkv'], 50], ['Some Person 2016', eps('Birthday party - ##.mkv'), 50], ['Some Person 2015|', eps('Birthday party - ##.mkv'), 50], ['Some Person|', eps('Birthday party 2014 ##.mkv'), 50],
  ['Some Person/Old', ['Birthday.mkv'], 50], ['Some Person 2014', ['Family.mkv', 'Holiday.mkv'], 50], ['Some Person    ', ['Birthday party.mkv'], 50], ['Some Person 2018', ['Birthday party.mkv'], 50], ['Some Person     ', ['Dune.2021.1080p.mkv', 'Inception.2010.1080p.mkv'], 148], ['Some Person      ', ['S01E01.mkv', 'Dark S01E02.mkv', 'Friends S01E03.mkv'], 50],
  // the same title, only written in another way, or names of episodes: as ever
  ['Spy x Family', eps('[SubGroup] SPYxFAMILY - ##.mkv', 12), 24, 'Spy x Family||series|anime', 'ani-SPY-x-FAMILY-2022'], ['Game of Thrones', eps('got.s01e##.mkv', 10), 55, 'Game of Thrones||series|', 'tv-Game-of-Thrones-2011'],
  ['Chernobyl ', ['Season 1/Vichnaya Pamyat.mkv', 'Season 1/Open Wide.mkv', 'Season 1/Please Remain Calm.mkv'], 60, 'Chernobyl||series|', 'tv-Chernobyl-2019'], ['Sherlock ', eps('## - A name.mkv', 3), 88, 'Sherlock||series|', 'tv-Sherlock-2010'],
  ['Amelie ', ['Amélie.mkv'], 122, 'Amelie||film|', 'film-Am-lie'], ['Dark ', eps('Dark - Secrets S01E##.mkv'), 50, 'Dark||series|', 'tv-Dark-2017'],
  // a chosen folder itself, "chosen|": by its own name only when the names of its videos or seasons say it too
  ['Breaking Bad|', [...eps('Season 1/Breaking Bad S01E##.mkv'), ...eps('Season 2/Breaking Bad S02E##.mkv')], 47, 'Breaking Bad||series|', 'tv-Breaking-Bad-2008'],
  ['Breaking Bad|', [...eps('Breaking Bad S01/S01E##.mkv'), ...eps('Breaking Bad S02/S02E##.mkv')], 47, 'Breaking Bad||series|', 'tv-Breaking-Bad-2008'],
  ['Breaking Bad|', [...eps('Season 1/##.mkv'), ...eps('Season 2/##.mkv')], 47], ['Breaking Bad|', eps('S01E##.mkv'), 47], ['Breaking Bad|', eps('Episode ##.mkv'), 47], ['Breaking Bad|', eps('Season 1/S01E##.mkv'), 47],
  ['Sherlock|', eps('Sherlock S01E##.mkv'), 88, 'Sherlock||series|', 'tv-Sherlock-2010'], ['Inception (2010)|', ['Inception.1080p.mkv'], 148, 'Inception|2010|film|', 'film-Inception'], ['The Matrix 1999|', ['The Matrix CD1.avi', 'The Matrix CD2.avi'], 68, 'The Matrix|1999|film|', 'film-The-Matrix'],
  ['Inception (2010)|', ['a.mkv'], 148], ['Personone 2019|', ['a.mkv'], 50], ['Personone 2019|', ['Birthday.mkv'], 50], ['Personone 2019|', ['Personone birthday.mkv', 'Personone at school.mkv'], 50], ['Personone 2019|', eps('##.mkv'), 50],
  ['Personone 2019|', ['Inception.2010.1080p.mkv'], 148, 'Inception|2010|film|', 'film-Inception'], ['Some Person|', eps('Dark S01E##.mkv'), 50, 'Dark||series|', 'tv-Dark-2017'], ['Dark|', eps('Dark Matter S01E##.mkv'), 45, 'Dark Matter||series|', null],
  ['Inception|', ['a.mkv'], 148], ['Inception|', ['Inception.mkv'], 148], ['Personone|', ['a.mkv', 'b.mkv'], 50], ['Personone |', eps('Clip ##.mkv'), 5], ['Personone|', eps('S01E##.mkv'), 50], ['Personone|', [...eps('Season 1/##.mkv'), ...eps('Season 2/##.mkv')], 50],
  ['Personone  |', ['Dark S01E01.mkv', 'Friends S01E02.mkv', 'Sherlock S01E03.mkv'], 50], ['Personone   |', [...eps('Dark S01/##.mkv'), ...eps('Dark S02/##.mkv')], 50, 'Dark||series|', 'tv-Dark-2017'], ['Personone    |', ['Dark/S01E01.mkv', 'Friends/S01E01.mkv'], 50],
  ['Personfour|', [...eps('Personfour S01/Dark S01E##.mkv'), ...eps('Personfour S02/Dark S02E##.mkv')], 50, 'Dark||series|', 'tv-Dark-2017'], ['Breaking Bad|', eps('الموسم الأول/Breaking Bad S01E##.mkv'), 47, 'Breaking Bad||series|', 'tv-Breaking-Bad-2008'],
  ['Videos|', eps('S01E##.mkv'), 47], ['Videos |', [...eps('Dark S01/##.mkv'), ...eps('Dark S02/##.mkv')], 50, 'Dark||series|', 'tv-Dark-2017'],
  ['أفلام ومسلسلات|', [...eps('Dark/S01E##.mkv'), 'Dune/a.mkv'], 50], ['أفلام ومسلسلات|', eps('الحلقة ##.mkv'), 50], ['شخص|', eps('الحلقة ##.mkv'), 50], ['ما وراء الطبيعة|', eps('مسلسل ما وراء الطبيعة الحلقة ##.mkv', 6), 45, 'ما وراء الطبيعة||series|', 'tv-Paranormal-2020'],
  // folders in one with an Arabic name: as in any other
  ['أفلام ومسلسلات|Breaking Bad', eps('S01E##.mkv'), 47, 'Breaking Bad||series|', 'tv-Breaking-Bad-2008'], ['أفلام ومسلسلات|ما وراء الطبيعة', eps('الحلقة ##.mkv', 6), 45, 'ما وراء الطبيعة||series|', 'tv-Paranormal-2020'],
  ['أفلام ومسلسلات|الموسم 1', eps('الحلقة ##.mkv'), 47, undefined, undefined, ['الموسم 1', 'الموسم 2']],
  // season folders directly in it
  ['Breaking Bad|Season 1', eps('Breaking Bad S01E##.mkv'), 47, 'Breaking Bad||1|series|', 'tv-Breaking-Bad-2008-s1', ['Season 1', 'Season 2', 'Extras']],
  ['Breaking Bad |S02', ['Breaking Bad - Seven Thirty-Seven.mkv', 'Breaking Bad - Grilled.mkv'], 47, 'Breaking Bad||2|series|', 'tv-Breaking-Bad-2008-s2', ['S01', 'S02']],
  ['Sherlock (2010)|Season 2', eps('Sherlock S02E##.mkv'), 88, 'Sherlock|2010|2|series|', 'tv-Sherlock-2010', ['Season 1', 'Season 2']],
  ...[eps('##.mkv'), eps('S01E##.mkv'), eps('Episode ##.mkv'), ['Birthday.mkv', 'School.mkv'], ['Birthday.mkv'], ['Personone at school.mkv', 'Birthday.mkv', 'Holiday.mkv']].flatMap(v => [['Breaking Bad|Season 1', v, 47, undefined, undefined, ['Season 1', 'Season 2']], ['Personone|Season 1', v, 47, undefined, undefined, ['Season 1', 'Season 2']]]),
  // a season card must not give away the name of a chosen folder whose videos are of another title
  ['Personone |Season 1', eps('Dark S01E##.mkv'), 50, 'Dark||1|series|', 'tv-Dark-2017', ['Season 1', 'Season 2']], ['Personone  |Season 1', ['Dark S01E01.mkv', 'Friends S01E02.mkv', 'Sherlock S01E03.mkv'], 50, undefined, undefined, ['Season 1', 'Season 2']],
  ['Personone|Season 1', eps('##.mkv'), 47, undefined, undefined, ['Season 1', 'Dune', 'Titanic']], ['Videos|Season 1', eps('##.mkv'), 47, undefined, undefined, ['Season 1', 'Season 2']],
];
