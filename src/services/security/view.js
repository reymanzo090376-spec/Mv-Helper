import { FIELDS } from './settings.js';

export const describeSection = (settings, section) => Object.entries(FIELDS[section])
  .map(([name, field]) => {
    const value = settings[section][name];
    const shown = field.type === 'bool' ? (value ? 'on' : 'off') : field.type === 'list' ? `${value.length} entries` : value;
    return `\`${name}\` ${field.label}: **${shown}**`;
  }).join('\n');
