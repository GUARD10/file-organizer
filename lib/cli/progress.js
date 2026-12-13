import { createStyles } from './styles.js';

export default class Progress {
  constructor(label, output = process.stdout, environment = process.env) {
    this.label = label;
    this.output = output;
    this.active = false;
    this.styles = createStyles(output, environment);
    this.interactive = Boolean(output.isTTY) && environment.TERM !== 'dumb';
  }

  update({ processed, total }) {
    this.stopDiscovery();

    const ratio = total === 0 ? 1 : Math.min(1, Math.max(0, processed / total));
    const counter = `${processed}/${total}`;
    const width = Math.max(8, Math.min(28, (this.output.columns ?? 80) - this.label.length - counter.length - 14));
    const filled = Math.round(ratio * width);
    const bar = this.styles.success('█'.repeat(filled)) + this.styles.muted('░'.repeat(width - filled));
    const percentage = `${Math.round(ratio * 100)}%`.padStart(4);
    const line = `  ${this.label}  ${bar}  ${counter} ${percentage}`;

    if (this.interactive) {
      this.output.write(`\r\x1b[2K${line}`);

      this.active = true;
    } else if (processed === total) {
      this.output.write(`${line}\n`);
    }
  }

  startDiscovery() {
    this.discoveryCounts = { directories: 0, files: 0 };

    if (!this.interactive) {
      this.output.write('  Discovering files…\n');
      return;
    }

    const frames = ['|', '/', '—', '\\'];
    let frame = 0;

    const render = () => {
      const { directories, files } = this.discoveryCounts;
      const marker = frames[frame++ % frames.length];

      this.output.write(`\r\x1b[2K  ${marker} Discovering files…  ${directories} folders · ${files} files`);
      this.active = true;
    };

    render();
    this.discoveryTimer = setInterval(render, 120);
    this.discoveryTimer.unref();
  }

  setDiscoveryCounts(counts) {
    this.discoveryCounts = counts;
  }

  stopDiscovery() {
    if (this.discoveryTimer) {
      clearInterval(this.discoveryTimer);
      this.discoveryTimer = undefined;
    }
  }

  finish() {
    this.stopDiscovery();

    if (this.active) {
      this.output.write('\n');
    }

    this.active = false;
  }
}
