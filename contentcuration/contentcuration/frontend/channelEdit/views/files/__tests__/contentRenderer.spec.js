import { mount } from '@vue/test-utils';
import ContentRenderer from '../ContentRenderer.vue';
import { factory } from '../../../store';

const store = factory();

const testFile = {
  id: 'test',
  url: '',
};

function makeWrapper(props = {}) {
  return mount(ContentRenderer, {
    store,
    attachTo: document.body,
    // ContentViewer is provided at runtime by the Kolibri core frontend
    // bundle's global Vue registration, which is not available under jest.
    stubs: {
      ContentViewer: true,
    },
    propsData: {
      file: {
        id: 'test',
        url: 'path',
        checksum: 'checksum',
        file_format: 'mp3',
        preset: {},
        ...props,
      },
    },
    computed: {
      getContentNodeFileById() {
        return () => {
          return {
            ...testFile,
            ...props,
          };
        };
      },
    },
  });
}

describe('contentRenderer', () => {
  it('should display file status during upload', () => {
    const wrapper = makeWrapper({ uploading: true });
    expect(wrapper.find('[data-test="progress"]').exists()).toBe(true);
  });
  it('should display an error if file failed', () => {
    const wrapper = makeWrapper({ error: 'nope' });
    expect(wrapper.find('[data-test="progress"]').exists()).toBe(true);
  });
  it('should render the content viewer once the file is ready', () => {
    const wrapper = makeWrapper();
    expect(wrapper.find('contentviewer-stub').exists()).toBe(true);
  });
});
