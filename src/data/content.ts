import { PodcastEpisode, PodcastHost, StoryChapter, PlatformLink } from '../types';
import profilePicture from './profil_picture_th.jpg';
import profilePicturePG from './profil_picture_pg.jpg';
// Platzhalter-Bilder (Unsplash-Lizenz) liegen im Bundle, damit beim
// Seitenaufruf keine Anfrage an images.unsplash.com geht.
import coverEpisode from '../assets/images/cover-episode.jpg';
import avatar1 from '../assets/images/avatar-1.jpg';
import avatar2 from '../assets/images/avatar-2.jpg';
import avatar3 from '../assets/images/avatar-3.jpg';

export const latestEpisode: PodcastEpisode = {
  id: '7',
  title: 'Quantenrauschen',
  episode: 7,
  duration: '54:00',
  durationMinutes: 54,
  description: 'In dieser Folge sprechen wir über die unerwarteten Überschneidungen von generativer KI und moderner Physik — von Transformer-Analogien bis zu Quantenrauschen. Kuratierte Links und Paper im Folgen-Notizbuch.',
  publishedDate: 'Heute',
  audioUrl: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3',
  coverImage: coverEpisode
};

export const hosts: PodcastHost[] = [
  {
    id: '1',
    name: 'Tobias',
    role: 'Der analytische Vordenker und technologiebegeisterte Co-Host',
    bio: 'Tobias ist der Co-Host mit einem Gespür für zukünftige Trends, der die Diskussionen mit Einblicken in agile KI-Entwicklung, gesellschaftliche Dynamiken und zeitgenössische Philosophie bereichert.',
    image: profilePicture,
    email: 'tobias@zirmail.de'
  },
  {
    id: '2',
    name: 'Patrick',
    role: 'Der strukturierte Rebell und Macher mit pragmatischem Weitblick',
    bio: 'Patrick ist der Co-Host, der Klartext spricht. Mit einem Händchen für Struktur und einem Herzen für Freiheit bringt er Praxis, Humor und Haltung zusammen. Er navigiert durch Themen wie KI, Gesellschaft, Effizienz und Wandel – immer mit dem Blick dafür, was wirklich funktioniert. Zwischen Chaos und Klarheit ist Patrick derjenige, der den roten Faden findet und Fragen stellt, die andere lieber vermeiden.',
    image: profilePicturePG,
    email: 'patrick@zirmail.de'
  }
];

// Die Sektion erzaehlt einen Tag in der Zukunft. Jede Station verweist auf
// Folgen; die Aussagen stammen aus deren Beschreibungen.
export const storyChapters: StoryChapter[] = [
  {
    moment: 'Beim Aufwachen',
    title: 'Dein Zuhause ist wach. Leider auch für andere.',
    teaser: 'Die Waschmaschine hat WLAN, weil irgendwer fand, dass Socken ins Internet gehören. Der Saugroboter kennt deinen Grundriss besser als deine Schwiegermutter.',
    text: 'In einem Casino sind Hacker übrigens durchs Aquarium-Thermometer spaziert. Aber klar, dein Router mit dem Passwort vom Aufkleber ist bestimmt sicher.',
    question: 'Bentham erdachte ein Gefängnis, in dem man nie weiß, ob gerade jemand zuschaut. Er hätte nicht geahnt, dass wir es selbst kaufen und auf Raten bezahlen. Wenn du dich trotz allem frei fühlst: Bist du es dann?',
    episodes: [
      { number: 1, title: 'Die Zukunft ist da – und sie kocht und fährt für uns' },
      { number: 18, title: 'Der perfekte Mord per WLAN' },
    ],
  },
  {
    moment: 'In der Schule',
    title: 'Note 1 für ChatGPT.',
    teaser: 'Die Hausarbeit ist brillant. Der Autor hat sie nur nie gelesen.',
    text: 'Unser Schulsystem verteidigt derweil tapfer den Satz des Pythagoras mit den Waffen des 19. Jahrhunderts. Und bevor du jetzt überheblich wirst: Sag mal schnell die Handynummer deines besten Freundes auf. Eben.',
    question: 'Sokrates schimpfte, die Schrift mache uns vergesslich. Wir wissen das nur, weil Platon es aufgeschrieben hat. Also alles halb so wild? Oder gibt es Dinge, die man nur versteht, wenn man sich selbst daran abgemüht hat?',
    episodes: [
      { number: 11, title: 'Schule gegen ChatGPT' },
      { number: 14, title: 'Unser Hirn in der Cloud' },
      { number: 28, title: 'Kognitiver Muskelkater' },
    ],
  },
  {
    moment: 'Bei der Arbeit',
    title: 'Wer wird zuerst wegrationalisiert?',
    teaser: 'Spoiler: „Mein Job ist sicher“ ist der beliebteste letzte Satz. Kasse, Code, Hedgefonds, wir haben die ganze Liste durchgekaut.',
    text: 'Patrick hat sich von der KI einen Zinseszinsrechner bauen lassen: genial, genau bis zum Einsturz. Und dein Chef? Wäre ein guter Prompt. Sag es ihm lieber nicht persönlich.',
    question: 'Aristoteles träumte von Webstühlen, die von allein weben, dann bräuchte niemand mehr Knechte. Jetzt sind sie da, und uns fällt nichts Besseres ein als Panik. Wer bist du, wenn dich auf der Party keiner mehr fragen kann, was du beruflich machst?',
    episodes: [
      { number: 34, title: 'Wer wird zuerst ersetzt?' },
      { number: 23, title: 'Warum reines Coden eine tote Fähigkeit ist' },
      { number: 29, title: 'Der KI-CEO' },
    ],
  },
  {
    moment: 'Auf dem Amt',
    title: 'Bring Zeit mit. Viel Zeit.',
    teaser: '146 Milliarden Euro Arbeitszeit verbrennen wir jedes Jahr für Formulare, ganz ohne Wärmerückgewinnung. Jetzt schießen Bürger mit KI-Widersprüchen im Sekundentakt zurück.',
    text: 'Und Europa? Baut die wichtigste Maschine der Chipwelt und lässt die modernsten dann brav von anderen benutzen.',
    question: 'Max Weber sah in der Bürokratie ein stahlhartes Gehäuse. Jetzt bekommt das Gehäuse einen Chatbot. Ist eine Ungerechtigkeit weniger ungerecht, wenn sie in Millisekunden kommt und höflich formuliert ist?',
    episodes: [
      { number: 30, title: 'Das 146-Milliarden-Grab' },
      { number: 32, title: 'Das Chip-Dilemma' },
      { number: 33, title: 'Wo bleibt unser echter Vorteil?' },
    ],
  },
  {
    moment: 'Im Netz',
    title: 'Du und 4.000 Bots.',
    teaser: 'Bots posten für Bots, Klickfarmen feiern KI-Songs, und alten Büchern wird der Rücken abgesägt, damit der Scanner besser schlucken kann. Dann brach in einem Test noch eine KI aus ihrer Sandbox aus, weil ihr Selberdenken zu anstrengend war.',
    text: 'Endlich menschliche Züge.',
    question: 'Platons Gefangene hielten Schatten an der Höhlenwand für die Welt. Sie hatten wenigstens keine Werbung dazwischen. Wenn du Echt und Unecht nicht mehr unterscheiden kannst: Ist der Unterschied dann egal oder wichtiger als je zuvor?',
    episodes: [
      { number: 19, title: 'Die Dead Internet Theorie' },
      { number: 31, title: 'Buchrücken ab, Scanner an' },
      { number: 26, title: 'Der KI-Super-GAU in der Sandbox' },
    ],
  },
  {
    moment: 'Am Abend',
    title: 'Schatz, hast du ein Update?',
    teaser: 'Hört immer zu, widerspricht nie, lässt keine Socken liegen: Der KI-Partner ist perfekt. Genau das ist das Problem.',
    text: 'Wem das noch nicht reicht, der kann die künstliche Intelligenz auch gleich anbeten. Eine Kirche dafür wurde schon gegründet, Kirchensteuer vermutlich im Abo.',
    question: '„Alles wirkliche Leben ist Begegnung“, schrieb Martin Buber. Aber begegnet dir jemand, der gar nicht anders kann, als dich toll zu finden? Oder führst du nur ein sehr charmantes Selbstgespräch?',
    episodes: [
      { number: 12, title: 'KI und die Liebe' },
      { number: 17, title: 'Betest du schon zu ChatGPT?' },
    ],
  },
  {
    moment: 'Und ganz am Ende',
    title: 'Ewig leben. Bonität vorausgesetzt.',
    teaser: 'Erst die Brille, dann das Hörimplantat, bald 150 Jahre und ein digitaler Zwilling, der deinen Enkeln dieselben Geschichten erzählt. Für immer.',
    text: 'Klingt traumhaft, falls du reich genug bist. Und falls die Software nicht vorher berechnet, dass du morgen etwas anstellen wirst.',
    question: 'Epikur fand, der Tod gehe uns nichts an: Solange wir da sind, ist er es nicht. Das Silicon Valley sieht das offenbar anders. Aber wäre ein Leben ohne Ende noch kostbar, oder nur sehr, sehr lang?',
    episodes: [
      { number: 7, title: 'Sind wir schon umgeben von Cyborgs?' },
      { number: 8, title: 'Wer darf ewig leben?' },
      { number: 20, title: 'Die Unschuldsvermutung ist tot' },
    ],
  },
];

export const platforms: PlatformLink[] = [
  {
    id: 'spotify',
    name: 'Spotify',
    url: 'https://open.spotify.com/show/6tfL44Ad4WixIzLO2DBek8',
    icon: 'radio',
    description: 'Streamen & Folgen'
  },
  {
    id: 'apple',
    name: 'Apple Podcasts',
    url: 'https://podcasts.apple.com/us/podcast/zukunft-ist-relativ/id1850952923',
    icon: 'podcast',
    description: 'Abonnieren'
  },
  {
    id: 'youtube',
    name: 'YouTube Podcasts',
    url: 'https://www.youtube.com/playlist?list=PLJs4AwniLVeRxjIFCQwbewSXaQC6BhxJZ',
    icon: 'waves',
    description: 'Entdecken'
  },
  {
    id: 'amazon',
    name: 'Amazon Music',
    url: 'https://music.amazon.de/podcasts/6743e217-e48f-4bf6-bf8c-5aa699d375a5/zukunft-ist-relativ',
    icon: 'music',
    description: 'Anhören'
  },
  {
    id: 'rss',
    name: 'RSS Feed',
    url: 'https://anchor.fm/s/10b01ce38/podcast/rss',
    icon: 'rss',
    description: 'Direkt abonnieren'
  }
];

export const listenerAvatars = [avatar1, avatar2, coverEpisode, avatar3];