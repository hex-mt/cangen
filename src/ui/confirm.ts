/** Asks before doing something that loses work. */
import { h } from './dom';

interface Question {
  title: string;
  detail: string;
  /** What each button does, in its own words. */
  confirm: string;
  cancel: string;
}

/** Resolves to true only if the person agrees. Escape counts as a no. */
export function confirm({ title, detail, confirm: yes, cancel: no }: Question): Promise<boolean> {
  const dialog = h(
    'dialog',
    { class: 'confirm', 'aria-labelledby': 'confirm-title', 'aria-describedby': 'confirm-detail' },
    h('h2', { id: 'confirm-title' }, title),
    h('p', { id: 'confirm-detail' }, detail),
    h(
      'form',
      { method: 'dialog' },
      h('button', { class: 'button', value: 'no', autofocus: true }, no),
      h('button', { class: 'button button-primary', value: 'yes' }, yes),
    ),
  );
  document.body.append(dialog);
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(dialog.returnValue === 'yes');
    });
  });
}
