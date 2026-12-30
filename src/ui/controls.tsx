import type { Settings } from '../core/store';
import type { ChangeSettings } from './App';
import { mastery } from '../core/mastery';

export function Choice<T extends string | number>(props: {
  id: string;
  label: string;
  value: T;
  options: [T, string][];
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="choice">
      <legend>{props.label}</legend>
      <div>
        {props.options.map(([value, text]) => (
          <label key={value}>
            <input
              type="radio"
              id={`${props.id}-${value}`}
              name={props.id}
              checked={props.value === value}
              onChange={() => props.onChange(value)}
            />
            <span>{text}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Toggle(props: { id: string; label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="toggle" htmlFor={props.id}>
      {props.label}
      <input
        id={props.id}
        type="checkbox"
        role="switch"
        checked={props.on}
        onChange={e => props.onChange(e.target.checked)}
      />
    </label>
  );
}

/** Settings that can change mid-session without disturbing the count. */
export function Feel({ settings, change }: { settings: Settings; change: ChangeSettings }) {
  return (
    <div className="feel">
      <Choice
        id="speed"
        label="Reply speed"
        value={settings.speed}
        onChange={speed => change({ speed })}
        options={[
          ['instant', 'Instant'],
          ['quick', 'Quick'],
          ['steady', 'Steady'],
        ]}
      />
      <Choice
        id="mistake"
        label="On a mistake"
        value={settings.onMistake}
        onChange={onMistake => change({ onMistake })}
        options={[
          ['retry', 'Retry move'],
          ['restart', 'Restart line'],
          ['continue', 'Keep going'],
        ]}
      />
      <label className="toggle" htmlFor="volume">
        Sound
        <input
          id="volume"
          type="range"
          min="0"
          max="1"
          step="0.1"
          value={settings.sound}
          onChange={e => change({ sound: Number(e.target.value) })}
        />
      </label>
      <Toggle id="hints" label="Show moves on new lines" on={settings.fadingHints} onChange={fadingHints => change({ fadingHints })} />
      <Toggle id="vibration" label="Vibration" on={settings.vibration} onChange={vibration => change({ vibration })} />
      <Toggle id="motion" label="Motion and effects" on={settings.motion} onChange={motion => change({ motion })} />
    </div>
  );
}

export function Level({ clean }: { clean: number }) {
  const m = mastery(clean);
  return (
    <span className={`level l${m.level}`}>
      <b>{m.name}</b>
      <i>
        <i style={{ width: `${m.progress * 100}%` }} />
      </i>
    </span>
  );
}
