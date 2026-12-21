import type { ImageSourcePropType } from 'react-native';
import type { MediaType } from './mediaGroups';

export type SectionIcon = MediaType | 'references' | 'questions';

export const sectionIcons: Record<SectionIcon, ImageSourcePropType> = {
  references: require('./assets/media-icons/bible.png'),
  questions: require('./assets/media-icons/questions.png'),
  wajvideo: require('./assets/media-icons/wajvideo.png'),
  shortmovie: require('./assets/media-icons/shortmovie.png'),
  shorts: require('./assets/media-icons/shorts.png'),
  song: require('./assets/media-icons/song.png'),
  movie: require('./assets/media-icons/movie.png'),
  testimony: require('./assets/media-icons/testimony.png'),
  blog: require('./assets/media-icons/blog.png'),
  sermon: require('./assets/media-icons/sermon.png'),
  podcast: require('./assets/media-icons/podcast.png'),
  book: require('./assets/media-icons/book.png'),
  other: require('./assets/media-icons/media.png'),
};
