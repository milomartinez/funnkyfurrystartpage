import { createApp } from 'vue';

import { t, uiLocale } from '@/browser';
import { rememberedTheme, useThemeSetting } from '@/themes/themes';
import App from './App.vue';
import './styles/theme.css';

// Before anything draws: the theme last used here (settings load later, asynchronously).
useThemeSetting(rememberedTheme());

const { lang, dir } = uiLocale();
document.documentElement.lang = lang;
document.documentElement.dir = dir;
document.title = t('newtabTitle');

createApp(App).mount('#app');
