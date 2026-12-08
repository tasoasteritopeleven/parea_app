import { useStore } from '../store';
import { useUIStore } from '../store/uiStore';
import HomeMinimal from '../components/home/HomeMinimal';
import HomeClassic from './HomeClassic';
import HomeVibrant from './HomeVibrant';
import HomeVibrantDark from './HomeVibrantDark';
import HomeNeon from './HomeNeon';
import HomeNeonDark from './HomeNeonDark';
import HomeBento from './HomeBento';
import HomeBentoDark from './HomeBentoDark';
import HomeActiveBuddies from './HomeActiveBuddies';
import HomeActiveBuddiesDark from './HomeActiveBuddiesDark';

export default function Home() {
  const theme = useStore((s) => s.theme);
  const minimalMode = useUIStore((s) => s.minimalMode);
  if (minimalMode) return <HomeMinimal />;
  switch (theme) {
    case 'vibrant':
      return <HomeVibrant />;
    case 'vibrant-dark':
      return <HomeVibrantDark />;
    case 'neon':
      return <HomeNeon />;
    case 'neon-dark':
      return <HomeNeonDark />;
    case 'bento':
      return <HomeBento />;
    case 'bento-dark':
      return <HomeBentoDark />;
    case 'activebuddies':
      return <HomeActiveBuddies />;
    case 'activebuddies-dark':
      return <HomeActiveBuddiesDark />;
    default:
      return <HomeClassic />;
  }
}
