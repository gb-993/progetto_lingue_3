import logging
import os
from logging.handlers import TimedRotatingFileHandler

LOG_FORMAT = "%(asctime)s %(levelname)s %(name)s: %(message)s"
LOG_FILE_NAME = "app.log"
DAYS_KEPT = 7
MAX_FILE_BYTES = 20 * 1024 * 1024

_configured = False


class CappedDailyFileHandler(TimedRotatingFileHandler):
    def __init__(self, filename: str, max_bytes: int = MAX_FILE_BYTES, days_kept: int = DAYS_KEPT):
        super().__init__(filename, when="midnight", backupCount=days_kept, encoding="utf-8", utc=True)
        self.max_bytes = max_bytes
        self.capped = False

    def emit(self, record: logging.LogRecord) -> None:
        try:
            if self.shouldRollover(record):
                self.doRollover()
                self.capped = False
            if self.capped:
                return
            if self.stream.tell() >= self.max_bytes:
                self.capped = True
                self.stream.write(
                    f"{self.formatter.formatTime(record)} WARNING app_logging: "
                    f"log file over {self.max_bytes} bytes, nothing more is written until midnight\n"
                )
                self.flush()
                return
            logging.FileHandler.emit(self, record)
        except Exception:
            self.handleError(record)


def configure_logging(log_dir: str | None) -> None:
    global _configured
    if _configured:
        return

    formatter = logging.Formatter(LOG_FORMAT)
    root = logging.getLogger()
    root.setLevel(logging.INFO)

    console = logging.StreamHandler()
    console.setFormatter(formatter)
    root.addHandler(console)

    if log_dir:
        os.makedirs(log_dir, exist_ok=True)
        file_handler = CappedDailyFileHandler(os.path.join(log_dir, LOG_FILE_NAME))
        file_handler.setFormatter(formatter)
        root.addHandler(file_handler)

    _configured = True
