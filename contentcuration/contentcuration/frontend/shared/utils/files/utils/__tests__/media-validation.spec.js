import { validateAudio } from '../audio';
import { validateVideo } from '../videos';
import { validateImage } from '../images';

describe('validateAudio (I6: media element cleanup)', () => {
  it('should clear audio.src after successful validation', async () => {
    let capturedAudio;
    const originalCreateElement = document.createElement;
    document.createElement = jest.fn(tag => {
      if (tag === 'audio') {
        capturedAudio = originalCreateElement.call(document, tag);

        let _src = '';
        Object.defineProperty(capturedAudio, 'src', {
          set(val) {
            _src = val;
            if (val) {
              setTimeout(
                () => capturedAudio.onloadedmetadata && capturedAudio.onloadedmetadata(),
                0,
              );
            }
          },
          get() {
            return _src;
          },
        });
        return capturedAudio;
      }
      return originalCreateElement.call(document, tag);
    });

    await validateAudio('blob:test-audio-url');

    // After validation, src should be cleared to release buffered data
    expect(capturedAudio.src).toBe('');

    document.createElement = originalCreateElement;
  });
});

describe('validateVideo (I6: media element cleanup)', () => {
  it('should clear video.src after successful validation', async () => {
    let capturedVideo;
    const originalCreateElement = document.createElement;
    document.createElement = jest.fn(tag => {
      if (tag === 'video') {
        capturedVideo = originalCreateElement.call(document, tag);
        let _src = '';
        Object.defineProperty(capturedVideo, 'src', {
          set(val) {
            _src = val;
            if (val) {
              setTimeout(
                () => capturedVideo.onloadedmetadata && capturedVideo.onloadedmetadata(),
                0,
              );
            }
          },
          get() {
            return _src;
          },
        });
        return capturedVideo;
      }
      return originalCreateElement.call(document, tag);
    });

    await validateVideo('blob:test-video-url');

    // After validation, src should be cleared to release buffered data
    expect(capturedVideo.src).toBe('');

    document.createElement = originalCreateElement;
  });
});

describe('validateImage (I6: media element cleanup)', () => {
  it('should clear img.src after successful validation', async () => {
    let capturedImg;
    const originalCreateElement = document.createElement;
    document.createElement = jest.fn(tag => {
      if (tag === 'img') {
        capturedImg = originalCreateElement.call(document, tag);
        let _src = '';
        Object.defineProperty(capturedImg, 'src', {
          set(val) {
            _src = val;
            if (val) {
              setTimeout(() => capturedImg.onload && capturedImg.onload(), 0);
            }
          },
          get() {
            return _src;
          },
        });
        return capturedImg;
      }
      return originalCreateElement.call(document, tag);
    });

    await validateImage('blob:test-image-url');

    // After validation, src should be cleared to release references
    expect(capturedImg.src).toBe('');

    document.createElement = originalCreateElement;
  });
});
