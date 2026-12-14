import { PodcastEpisode, PodcastHost, Topic, PlatformLink } from '../types';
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
  description: 'In dieser Folge sprechen wir über die unerwarteten Überschneidungen von generativer KI und moderner Physik — von Transformer-Analogien bis zu Quantenrauschen. Kuratierte Links und Paper im Episoden-Notizbuch.',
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
    bio: 'Patrick ist der Co-Host, der Klartext spricht.  mit einem Händchen für Struktur und einem Herzen für Freiheit bringt er Praxis, Humor und Haltung zusammen. Er navigiert durch Themen wie KI, Gesellschaft, Effizienz und Wandel – immer mit dem Blick dafür, was wirklich funktioniert. Zwischen Chaos und Klarheit ist Patrick derjenige, der den roten Faden findet und Fragen stellt, die andere lieber vermeiden.',
    image: profilePicturePG,
    email: 'patrick@zirmail.de'
  }
];

export const topics: Topic[] = [
  {
    id: '1',
    title: 'KI & Kreativität',
    description: 'Von Prompt-Poesie bis zu neuartigen Entwurfsprozessen: Wo Maschinen Inspiration finden — und wir Grenzen verschieben.',
    icon: 'sparkles',
    tags: ['generative-modelle', 'multimodal']
  },
  {
    id: '2',
    title: 'Nachhaltige Tech-Wetten',
    description: 'Infrastruktur, die bleibt: Effizienz, Energie und die Kunst, langfristig richtig zu wetten.',
    icon: 'leaf',
    tags: ['effizienz', 'infra', 'klima']
  },
  {
    id: '3',
    title: 'Die Zukunft des Körpers',
    description: 'Neuro-Interfaces, Biohacking und Langlebigkeit — der Körper als erweiterbare Plattform.',
    icon: 'activity',
    tags: ['neuro', 'bio', 'sensorik']
  }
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