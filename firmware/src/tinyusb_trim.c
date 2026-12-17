// Stub out unused TinyUSB device/host class drivers on the Matter ESP32-S2 build.
// LumiFlow's LOLIN S2 Mini only uses USB CDC (Serial) for Ambilight + bootloader restart;
// omitting NCM, Audio, MSC, DFU, HID, MIDI, Vendor, and USB Host class drivers saves ~26 KB
// of static .dram0.bss so native Matter (Google Home / Apple Home) fits comfortably in DRAM.
#include <sdkconfig.h>

#if defined(LF_MATTER) && CONFIG_TINYUSB_ENABLED

#include <stdbool.h>
#include <stdint.h>

#define STUB_USBD_CLASS(prefix)                                                                    \
  void prefix##_init(void) {}                                                                      \
  bool prefix##_deinit(void) { return true; }                                                      \
  void prefix##_reset(uint8_t rhport) { (void)rhport; }                                            \
  uint16_t prefix##_open(uint8_t rhport, const void *itf_desc, uint16_t max_len) {                 \
    (void)rhport;                                                                                  \
    (void)itf_desc;                                                                                \
    (void)max_len;                                                                                 \
    return 0;                                                                                      \
  }                                                                                                \
  bool prefix##_control_xfer_cb(uint8_t rhport, uint8_t stage, const void *request) {              \
    (void)rhport;                                                                                  \
    (void)stage;                                                                                   \
    (void)request;                                                                                 \
    return false;                                                                                  \
  }                                                                                                \
  bool prefix##_xfer_cb(uint8_t rhport, uint8_t ep_addr, int event, uint32_t xferred_bytes) {      \
    (void)rhport;                                                                                  \
    (void)ep_addr;                                                                                 \
    (void)event;                                                                                   \
    (void)xferred_bytes;                                                                           \
    return false;                                                                                  \
  }

#define STUB_USBH_CLASS(prefix)                                                                    \
  bool prefix##_init(void) { return true; }                                                        \
  bool prefix##_deinit(void) { return true; }                                                      \
  bool prefix##_open(uint8_t rhport, uint8_t dev_addr, const void *itf_desc, uint16_t max_len) {   \
    (void)rhport;                                                                                  \
    (void)dev_addr;                                                                                \
    (void)itf_desc;                                                                                \
    (void)max_len;                                                                                 \
    return false;                                                                                  \
  }                                                                                                \
  bool prefix##_set_config(uint8_t daddr, uint8_t itf_num) {                                       \
    (void)daddr;                                                                                   \
    (void)itf_num;                                                                                 \
    return false;                                                                                  \
  }                                                                                                \
  bool prefix##_xfer_cb(uint8_t daddr, uint8_t ep_addr, int event, uint32_t xferred_bytes) {       \
    (void)daddr;                                                                                   \
    (void)ep_addr;                                                                                 \
    (void)event;                                                                                   \
    (void)xferred_bytes;                                                                           \
    return false;                                                                                  \
  }                                                                                                \
  void prefix##_close(uint8_t daddr) { (void)daddr; }

// Unused USB Device classes (keeps CDC intact for COM3 Ambilight)
STUB_USBD_CLASS(netd)
STUB_USBD_CLASS(audiod)
STUB_USBD_CLASS(mscd)
STUB_USBD_CLASS(dfu_moded)
STUB_USBD_CLASS(dfu_rtd)
STUB_USBD_CLASS(hidd)
STUB_USBD_CLASS(midid)
STUB_USBD_CLASS(vendord)

bool audiod_xfer_isr(uint8_t rhport, uint8_t ep_addr, int event, uint32_t xferred_bytes) {
  (void)rhport;
  (void)ep_addr;
  (void)event;
  (void)xferred_bytes;
  return false;
}
void audiod_sof_isr(uint8_t rhport, uint32_t frame_count) {
  (void)rhport;
  (void)frame_count;
}

// Unused USB Host classes
STUB_USBH_CLASS(hidh)
STUB_USBH_CLASS(cdch)
STUB_USBH_CLASS(msch)

#endif
