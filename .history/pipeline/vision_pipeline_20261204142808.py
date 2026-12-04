Set-Content -Path "pipeline\vision_pipeline.py" -Encoding UTF8 -Value @'
import cv2
import numpy as np
import psycopg2
from ultralytics import YOLO

RTSP_URL = "rtsp://localhost:8554/traffic"
VEHICLE_CLASSES = {2: "car", 3: "motorcycle", 5: "bus", 7: "truck"}
LINE_Y_RATIO = 0.60

DB_CONFIG = {
    "host": "localhost",
    "port": 5432,
    "dbname": "vehicle_analytics",
    "user": "postgres",
    "password": "vaish8485",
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


def insert_vehicle_event(conn, cursor, vehicle_id: int, vehicle_type: str, color: str, direction: str):
    query = """
        INSERT INTO vehicle_events (vehicle_id, vehicle_type, color, direction)
        VALUES (%s, %s, %s, %s);
    """
    cursor.execute(query, (vehicle_id, vehicle_type, color, direction))
    conn.commit()


def main():
    conn = psycopg2.connect(**DB_CONFIG)
    cursor = conn.cursor()

    model = YOLO("yolov8n.pt")

    cap = cv2.VideoCapture(RTSP_URL)
    if not cap.isOpened():
        print("Error: Could not open RTSP stream:", RTSP_URL)
        return

    prev_centers = {}
    counted_ids = set()
    in_count = 0
    out_count = 0

    print("Pipeline running... Press 'q' in the video window to stop.")

    while True:
        ret, frame = cap.read()
        if not ret:
            print("Stream frame missed, retrying...")
            continue

        frame_h, frame_w, _ = frame.shape
        line_y = int(frame_h * LINE_Y_RATIO)

        results = model.track(
            frame,
            persist=True,
            classes=list(VEHICLE_CLASSES.keys()),
            verbose=False,
        )

        cv2.line(frame, (0, line_y), (frame_w, line_y), (0, 255, 255), 2)
        cv2.putText(
            frame,
            f"IN: {in_count}  OUT: {out_count}",
            (20, 40),
            cv2.FONT_HERSHEY_SIMPLEX,
            1.0,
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

                    if prev_cy < line_y <= cy:
                        direction = "IN"
                        in_count += 1
                    elif prev_cy > line_y >= cy:
                        direction = "OUT"
                        out_count += 1

                    if direction:
                        crop = frame[max(0, y1):max(0, y2), max(0, x1):max(0, x2)]
                        color = detect_color(crop)
                        insert_vehicle_event(conn, cursor, track_id, v_type, color, direction)
                        counted_ids.add(track_id)
                        print(f"[DB SAVED] ID={track_id} | Type={v_type} | Color={color} | Dir={direction}")

                prev_centers[track_id] = cy

                cv2.rectangle(frame, (x1, y1), (x2, y2), (0, 255, 0), 2)
                cv2.circle(frame, (cx, cy), 4, (0, 0, 255), -1)
                cv2.putText(
                    frame,
                    f"#{track_id} {v_type}",
                    (x1, max(20, y1 - 8)),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.55,
                    (0, 255, 0),
                    2,
                )

        cv2.imshow("Vehicle Analytics Pipeline", frame)
        if cv2.waitKey(1) & 0xFF == ord("q"):
            break

    cap.release()
    cv2.destroyAllWindows()
    cursor.close()
    conn.close()


if __name__ == "__main__":
    main()

