// Keyboard and mouse input. Keys are tracked as a held set so the world can
// read them each fixed step; clicks are queued as world-space points (the
// renderer translates screen pixels into vale coordinates).

export function createInput(canvas) {
  const input = {
    keys: new Set(),
    /** World-space click points waiting to be consumed, oldest first. */
    clicks: [],
    /** Latest mouse position in canvas pixels (for the aim indicator). */
    mouseX: 0,
    mouseY: 0,
    /** Converts canvas pixels to world coordinates; set by the renderer. */
    toWorld: (x, y) => ({ x, y }),
    /** True while the player holds the mouse button (hold to keep swinging). */
    mouseDown: false,
  };

  const KEYMAP = {
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    Space: 'action',
    KeyQ: 'eat',
    Digit1: 'craft1', Digit2: 'craft2', Digit3: 'craft3',
    KeyP: 'pause', KeyM: 'mute', Enter: 'start',
  };

  function press(event) {
    const name = KEYMAP[event.code];
    if (!name) return;
    if (name === 'action' || name === 'start') event.preventDefault();
    if (event.repeat) return;
    input.keys.add(name);
    if (name === 'pause' || name === 'mute' || name === 'start') {
      input.pressed = input.pressed || new Set();
      input.pressed.add(name);
    }
  }

  function release(event) {
    const name = KEYMAP[event.code];
    if (name) input.keys.delete(name);
  }

  function mouseMove(event) {
    const rect = canvas.getBoundingClientRect();
    input.mouseX = event.clientX - rect.left;
    input.mouseY = event.clientY - rect.top;
  }

  function mouseDown(event) {
    const rect = canvas.getBoundingClientRect();
    input.mouseX = event.clientX - rect.left;
    input.mouseY = event.clientY - rect.top;
    input.mouseDown = true;
    input.clicks.push(input.toWorld(input.mouseX, input.mouseY));
  }

  function mouseUp() {
    input.mouseDown = false;
  }

  window.addEventListener('keydown', press);
  window.addEventListener('keyup', release);
  canvas.addEventListener('mousemove', mouseMove);
  canvas.addEventListener('mousedown', mouseDown);
  window.addEventListener('mouseup', mouseUp);
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  /** Edge-triggered keys (pause, mute, start) pressed since the last call. */
  input.pressed = new Set();
  input.takePressed = function takePressed(name) {
    if (!input.pressed.has(name)) return false;
    input.pressed.delete(name);
    return true;
  };

  input.consumeClick = function consumeClick() {
    return input.clicks.shift() || null;
  };

  input.held = function held(name) {
    return input.keys.has(name);
  };

  return input;
}
