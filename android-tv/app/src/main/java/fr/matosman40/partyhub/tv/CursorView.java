package fr.matosman40.partyhub.tv;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.view.View;

/** Pointeur déplacé à la télécommande, pour les rares écrans que les flèches ne savent pas parcourir. */
final class CursorView extends View {
    private final Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint edge = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path arrow = new Path();
    float x = -1;
    float y = -1;

    CursorView(Context context) {
        super(context);
        float u = getResources().getDisplayMetrics().density;
        fill.setColor(Color.rgb(255, 212, 59));
        edge.setColor(Color.rgb(20, 18, 46));
        edge.setStyle(Paint.Style.STROKE);
        edge.setStrokeWidth(2 * u);
        edge.setStrokeJoin(Paint.Join.ROUND);
        arrow.moveTo(0, 0);
        arrow.lineTo(0, 22 * u);
        arrow.lineTo(6 * u, 17 * u);
        arrow.lineTo(10 * u, 26 * u);
        arrow.lineTo(14 * u, 24 * u);
        arrow.lineTo(10 * u, 15.5f * u);
        arrow.lineTo(18 * u, 15 * u);
        arrow.close();
        setFocusable(false);
        setVisibility(GONE);
    }

    void moveBy(float dx, float dy) {
        x = Math.max(0, Math.min(getWidth() - 1, x + dx));
        y = Math.max(0, Math.min(getHeight() - 1, y + dy));
        invalidate();
    }

    @Override
    protected void onSizeChanged(int w, int h, int oldW, int oldH) {
        if (x < 0) {
            x = w / 2f;
            y = h / 2f;
        }
    }

    @Override
    protected void onDraw(Canvas canvas) {
        canvas.translate(x, y);
        canvas.drawPath(arrow, fill);
        canvas.drawPath(arrow, edge);
    }
}
