import os
import time
import cv2
import numpy as np
import psycopg2
from ultralytics import YOLO

RTSP_URL = os.getenv("RTSP_URL", "rtsp://localhost:8554/traffic")
FALLBACK_VIDEO = os.getenv("FALLBACK_VIDEO", "")  # Optional: e.g. mediamtx/traffic.mp4
VEHICLE_CLASSES = {2: "car", 3: "motorcycle", 5: "bus", 7: "truck"}
LINE_Y_RATIO = float(os.getenv("LINE_Y_RATIO", "0.55"))
LINE_BAND = int(os.getenv("LINE_BAND", "12"))
FRAME_WIDTH = int(os.getenv("FRAME_WIDTH", "640"))
FRAME_HEIGHT = int(os.getenv("FRAME_HEIGHT", "360"))
MODEL_PATH = os.getenv("MODEL_PATH", "yolov8n.pt")

DB_CONFIG = {
    "host": os.getenv("DB_HOST", "localhost"),
    "port": int(os.getenv("DB_PORT", "5432")),
    "dbname": os.getenv("DB_NAME", "vehicle_analytics"),
    "user": os.getenv("DB_USER", "postgres"),
    "password": os.getenv("DB_PASSWORD", "vaish8485"),
}


def detect_color(bgr_crop: np.ndarray) -> str:
    if bgr_crop.size == 0:
        return "unknown"

    h, w, _ = bgr_crop.shape
    y1, y2 = int(h * 0.2), int(h * 0.8)
    x1, x2 = int(w * 0.2), int(w * 0.8)
    center_crop = bgr_crop[y1:y2, x1:x2]
    if center_crop.size == 0:
        center_crop = bgr_crop

    hsv = cv2.cvtColor(center_crop, cv2.COLOR_BGR2HSV)
    mean_h, mean_s, mean_v = cv2.mean(hsv)[:3]

    if mean_v < 55:
        return "black"
    if mean_s < 45 and mean_v > 175:
        return "white"
    if mean_s < 50:
        return "gray"
    if mean_h < 10 or mean_h >= 170:
        return "red"
    if 10 <= mean_h < 25:
        return "orange"
    if 25 <= mean_h < 35:
        return "yellow"
    if 35 <= mean_h < 85:
        return "green"
    if 85 <= mean_h < 130:
        return "blue"
    return "other"


def get_db_connection(existing_conn=None):
    if existing_conn is not None and existing_conn.closed == 0:
        return existing_conn
    conn = psycopg2.connect(**DB_CONFIG)
    conn.autocommit = False
    return conn


def insert_vehicle_event(conn, vehicle_id: int, vehicle_type: str, color: str, direction: str):
    query = """
        INSERT INTO vehicle_events (vehicle_id, vehicle_type, color, direction)
        VALUES (%s, %s, %s, %s);
    """
    with conn.cursor() as cursor:
        cursor.execute(query, (vehicle_id, vehicle_type, color, direction))
    conn.commit()


def open_capture(source: str):
    if source.startswith("rtsp://"):
        os.environ["OPENCV_FFMPEG_CAPTURE_OPTIONS"] = "rtsp_transport;tcp|stimeout;5000000"
    cap = cv2.VideoCapture(source, cv2.CAP_FFMPEG)
    if cap.isOpened():
        cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
        if hasattr(cv2, "CAP_PROP_OPEN_TIMEOUT_MSEC"):
            cap.set(cv2.CAP_PROP_OPEN_TIMEOUT_MSEC, 8000)
        if hasattr(cv2, "CAP_PROP_READ_TIMEOUT_MSEC"):
            cap.set(cv2.CAP_PROP_READ_TIMEOUT_MSEC, 8000)
    return cap


def main():
    conn = get_db_connection()
    model = YOLO(MODEL_PATH)

    active_source = RTSP_URL
    cap = open_capture(active_source)

    if not cap.isOpened() and FALLBACK_VIDEO:
        print(f"RTSP unavailable, switching to fallback video: {FALLBACK_VIDEO}")
        active_source = FALLBACK_VIDEO
        cap = open_capture(active_source)

    if not cap.isOpened():
        print("Error: Could not open video/RTSP stream:", RTSP_URL)
        conn.close()
        return

    prev_centers = {}
    counted_ids = set()
    in_count = 0
    out_count = 0
    missed_frames = 0

    print(f"Pipeline running on {active_source}... Press 'q' in the video window to stop.")

    try:
        while True:
            grabbed = cap.grab()
            if not grabbed:
                missed_frames += 1
                if missed_frames >= 15:
                    print("Stream interrupted, reconnecting...")
                    cap.release()
                    time.sleep(1.5)
                    cap = open_capture(active_source)
                    missed_frames = 0
                continue

            ret, frame = cap.retrieve()
            if not ret or frame is None:
                missed_frames += 1
                continue

            missed_frames = 0
            frame = cv2.resize(frame, (FRAME_WIDTH, FRAME_HEIGHT))
            frame_h, frame_w, _ = frame.shape
            line_y = int(frame_h * LINE_Y_RATIO)

            results = model.track(
                frame,
                persist=True,
                classes=list(VEHICLE_CLASSES.keys()),
                imgsz=416,
                verbose=False,
            )

            cv2.line(frame, (0, line_y), (frame_w, line_y), (0, 255, 255), 2)
            cv2.putText(
                frame,
                f"IN: {in_count}  OUT: {out_count}",
                (20, 35),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.9,
                (0, 255, 255),
                2,
            )

            if results and results[0].boxes is not None and results[0].boxes.id is not None:
                boxes = results[0].boxes.xyxy.cpu().numpy()
                track_ids = results[0].boxes.id.int().cpu().tolist()
                cls_ids = results[0].boxes.cls.int().cpu().tolist()

                for box, track_id, cls_id in zip(boxes, track_ids, cls_ids):
                    x1, y1, x2, y2 = map(int, box)
                    cx = (x1 + x2) // 2
                    cy = (y1 + y2) // 2
                    v_type = VEHICLE_CLASSES.get(cls_id, "vehicle")

                    if track_id in prev_centers and track_id not in counted_ids:
                        prev_cy = prev_centers[track_id]
                        direction = None

                        if prev_cy < (line_y - LINE_BAND) and cy >= (line_y - LINE_BAND):
                            direction = "IN"
                            in_count += 1
                        elif prev_cy > (line_y + LINE_BAND) and cy <= (line_y + LINE_BAND):
                            direction = "OUT"
                            out_count += 1

                        if direction:
                            crop = frame[max(0, y1):max(0, y2), max(0, x1):max(0, x2)]
                            color = detect_color(crop)
                            try:
                                conn = get_db_connection(conn)
                                insert_vehicle_event(conn, track_id, v_type, color, direction)
                            except Exception as db_err:
                                print(f"[DB ERROR] {db_err}, reconnecting...")
                                try:
                                    conn.rollback()
                                    conn.close()
                                except Exception:
                                    pass
                                conn = get_db_connection()
                                insert_vehicle_event(conn, track_id, v_type, color, direction)

                            counted_ids.add(track_id)
                            print(f"[DB SAVED] ID={track_id} | Type={v_type} | Color={color} | Dir={direction}")

                    prev_centers[track_id] = cy

                    cv2.rectangle(frame, (x1, y1), (x2, y2), (0, 255, 0), 2)
                    cv2.circle(frame, (cx, cy), 4, (0, 0, 255), -1)
                    cv2.putText(
                        frame,
                        f"#{track_id} {v_type}",
                        (x1, max(18, y1 - 6)),
                        cv2.FONT_HERSHEY_SIMPLEX,
                        0.5,
                        (0, 255, 0),
                        2,
                    )

            cv2.imshow("Vehicle Analytics Pipeline", frame)
            if cv2.waitKey(1) & 0xFF == ord("q"):
                break
    finally:
        cap.release()
        cv2.destroyAllWindows()
        if conn and conn.closed == 0:
            conn.close()


if __name__ == "__main__":
    main()