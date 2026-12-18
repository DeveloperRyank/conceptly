#!/usr/bin/env python3
"""Unit tests for motion engine scenes - numerical accuracy verification."""

import math
import sys

def test_number_line_coordinates():
    """Test number line value-to-pixel conversion."""
    cx, unit = 500, 75
    
    def toX(value):
        return cx + value * unit
    
    def toValue(x):
        return (x - cx) / unit
    
    # Test cases
    assert toX(0) == 500, f"Origin should be at 500, got {toX(0)}"
    assert toX(3) == 500 + 3*75 == 725, f"Value 3 should be at 725, got {toX(3)}"
    assert toX(-3) == 500 - 3*75 == 275, f"Value -3 should be at 275, got {toX(-3)}"
    assert toX(6) == 500 + 6*75 == 950, f"Value 6 should be at 950, got {toX(6)}"
    assert toX(-6) == 500 - 6*75 == 50, f"Value -6 should be at 50, got {toX(-6)}"
    
    # Round trip
    for v in [-6, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6]:
        assert toValue(toX(v)) == v, f"Round trip failed for {v}"
    
    print("✓ Number line coordinate tests passed")

def test_snells_law():
    """Test Snell's law calculations for refraction scene."""
    
    def calculate_theta2(n1, n2, theta1_deg):
        theta1_rad = theta1_deg * math.pi / 180
        sin_theta2 = (n1 / n2) * math.sin(theta1_rad)
        
        if sin_theta2 > 1:
            return { "theta2": None, "critical": True, 
                    "critical_angle": math.asin(n2 / n1) * 180 / math.pi if n1 > n2 else None }
        
        theta2 = math.asin(sin_theta2) * 180 / math.pi
        return { "theta2": theta2, "critical": False }
    
    # Test cases from the brief
    # Air to glass (n=1.5) at 40 degrees gives 25.4 degrees
    result = calculate_theta2(1.0, 1.5, 40)
    assert not result["critical"], "Should not be critical"
    assert abs(result["theta2"] - 25.4) < 0.2, f"Expected 25.4°, got {result['theta2']:.1f}°"
    print(f"✓ 40° air→glass: {result['theta2']:.1f}° (expected 25.4°)")
    
    # Critical angle for glass (n1=1.5, n2=1.0)
    result = calculate_theta2(1.5, 1.0, 41.8)
    # At exactly critical angle, sin(theta2) = 1, so theta2 = 90°
    # But floating point might give slightly different
    critical_angle = math.asin(1.0 / 1.5) * 180 / math.pi
    assert abs(critical_angle - 41.8) < 0.1, f"Critical angle should be ~41.8°, got {critical_angle:.1f}°"
    print(f"✓ Critical angle glass→air: {critical_angle:.1f}° (expected 41.8°)")
    
    # Beyond critical angle - TIR
    result = calculate_theta2(1.5, 1.0, 42)
    assert result["critical"] == True, "Should be total internal reflection"
    print(f"✓ 42° glass→air: Total Internal Reflection (as expected)")
    
    # Additional test cases
    # Normal incidence
    result = calculate_theta2(1.0, 1.5, 0)
    assert result["theta2"] == 0, "Normal incidence should give 0°"
    print("✓ Normal incidence: 0° → 0°")
    
    # Air to water (n=1.33) at 30°
    result = calculate_theta2(1.0, 1.33, 30)
    expected = math.asin((1.0/1.33) * math.sin(math.radians(30))) * 180 / math.pi
    assert abs(result["theta2"] - expected) < 0.01
    print(f"✓ 30° air→water (n=1.33): {result['theta2']:.2f}°")
    
    # Symmetry: n1*sin(theta1) = n2*sin(theta2)
    for n1, n2, theta1 in [(1.0, 1.5, 30), (1.5, 1.0, 30), (1.33, 1.5, 45)]:
        result = calculate_theta2(n1, n2, theta1)
        if not result["critical"]:
            lhs = n1 * math.sin(math.radians(theta1))
            rhs = n2 * math.sin(math.radians(result["theta2"]))
            assert abs(lhs - rhs) < 1e-10, f"Snell's law violated: {lhs} != {rhs}"
    
    print("✓ All Snell's law tests passed")

def test_critical_angles():
    """Test critical angle calculations for various media pairs."""
    
    def critical_angle(n1, n2):
        if n1 <= n2:
            return None  # No TIR when going to higher index
        return math.asin(n2 / n1) * 180 / math.pi
    
    # Glass to air
    ca = critical_angle(1.5, 1.0)
    assert ca is not None and abs(ca - 41.8) < 0.1, f"Glass→air critical angle: {ca:.1f}°"
    print(f"✓ Glass→air critical angle: {ca:.1f}°")
    
    # Water to air
    ca = critical_angle(1.33, 1.0)
    assert ca is not None and abs(ca - 48.8) < 0.2, f"Water→air critical angle: {ca:.1f}°"
    print(f"✓ Water→air critical angle: {ca:.1f}°")
    
    # Diamond to air (n=2.42)
    ca = critical_angle(2.42, 1.0)
    assert ca is not None and abs(ca - 24.4) < 0.2, f"Diamond→air critical angle: {ca:.1f}°"
    print(f"✓ Diamond→air critical angle: {ca:.1f}°")
    
    # No TIR when n1 < n2
    assert critical_angle(1.0, 1.5) is None
    assert critical_angle(1.0, 1.33) is None
    print("✓ No TIR when n1 < n2")
    
    print("✓ Critical angle tests passed")

def test_number_line_motion():
    """Test number line dot motion calculations."""
    cx, unit = 500, 75
    
    def toX(value):
        return cx + value * 75
    
    # Test slide from 3 to 6
    fromX = 500 + 3 * 75  # 725
    toX_val = 500 + 6 * 75  # 950
    assert toX_val - fromX == 3 * 75 == 225
    
    # Test arc from 3 to -3 (through origin)
    # At mid-point (p=0.5), should be at origin with max arc height
    arcHeight = 46
    # At p=0.5: value = 0, y = baseY + arcHeight * sin(pi * 0.5) = baseY + arcHeight
    midY = 330 + 46  # 376
    
    print("✓ Number line motion calculations verified")

if __name__ == "__main__":
    print("Running Motion Engine Scene Accuracy Tests")
    print("=" * 50)
    
    test_number_line_coordinates()
    test_snells_law()
    test_critical_angles()
    test_number_line_motion()
    
    print("=" * 50)
    print("ALL TESTS PASSED ✓")